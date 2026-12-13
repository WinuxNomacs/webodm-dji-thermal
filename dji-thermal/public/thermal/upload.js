// A thermal task's upload: WebODM's API creates a partial task, the plugin's converts each photo into it (a few at
// a time), the text files (GCP, geo.txt, image_groups.txt) go in with the photos' names changed to the images',
// and WebODM's API commits the task, which starts processing. A photo that is not a thermal image is ignored, one
// that fails stays out with its reason; a task left with no image is removed.
//
// With keepPhotos, the task is first made a DJI Thermal Analyzer dataset too, each photo's conversion also keeps it
// there (no second upload), the other photos (otherPhotos: the RGB ones, another camera's) are uploaded to it, and
// its analysis starts once the task is committed. The dataset goes with the task if the upload fails.
//
// Normalized or harmonized (frames), every photo is needed before any is converted: the task is made a dataset, the
// photos are uploaded to it, and the server converts them in a workset of the dataset (the panel's measurement values
// and frames settings), whose TIFFs then go into the task, which the server commits (api.py TaskWorkset), with the
// plan's options (planOptions) once it has analyzed the dataset.
//
// With maxPitch, only the photos at or below it go into the task: as is, the others are not converted (but kept in the
// dataset with the other photos); normalized, the workset leaves them out.
import { tiffName, withImagesRenamed, worksetTiffName } from './textFiles';
import { byPitch } from './plan';
import core from '../analyzer_core';

// Photos converted at once: each is converted inside its request, so on a one-CPU server (WebODM starts 2 x CPUs + 1
// web workers) two leave one for every other page
export const CONCURRENCY = 2;
export const DATASET_BATCH = 10;    // other photos per request to the dataset, as the Analyzer's own upload

export const NO_IMAGES = "None of the photos could be converted: the task was not created.";

// The task's hidden tag (conversion_tasks.THERMAL_TASK_TAG): its panel then offers a dataset for its photos (main.js)
export const THERMAL_TASK_TAG = ".dji-thermal-task";

// send(attempt) again when the server never answered it (dropped on the way, or timed out: no status) or its proxy
// answered for it, after each of the Analyzer's upload waits (analyzer_core.js). Safe for the photos: each is kept by its
// name, one sent again replaces itself. pause(ms): the wait, a promise.
export const RETRIES = core.RETRY_WAITS_MS.length;
export function retried(send, pause = ms => new Promise(resolve => setTimeout(resolve, ms)), attempt = 0){
    return send(attempt).catch(e => {
        if (!core.unanswered(e.status) || attempt >= RETRIES) throw e;
        return pause(core.RETRY_WAITS_MS[attempt]).then(() => retried(send, pause, attempt + 1));
    });
}

// A beforeunload handler that asks before the page is left while busy() (an upload running): leaving would stop it half
// way, a partial task left with some of the photos
export function leaveWarning(busy){
    return e => {
        if (!busy()) return undefined;
        e.preventDefault();
        e.returnValue = "";
        return "";
    };
}

// The fields of WebODM's task creation (as its own upload, without resizing)
export function taskData(taskInfo){
    return {
        name: taskInfo.name,
        options: taskInfo.options,
        processing_node: taskInfo.selectedNode.id,
        auto_processing_node: taskInfo.selectedNode.key == "auto",
        partial: true,
        align_to: taskInfo.alignTo,
        tags: [THERMAL_TASK_TAG]
    };
}

// api: the server calls (see serverApi.js), each returning a promise. onProgress({done, total, converted,
// ignored, failed, uploading}) after each photo, with waiting: true while the server doesn't answer. pitches: a Map of each photo's gimbal pitch (plan.gimbalPitch).
export default class ThermalUpload {
    constructor({projectId, taskInfo, photos, textFiles, measurement, api, onProgress, concurrency, keepPhotos, otherPhotos,
                 frames, maxPitch, pitches, planOptions}){
        this.projectId = projectId;
        this.taskInfo = taskInfo;
        this.textFiles = textFiles || [];
        this.measurement = measurement;
        this.api = api;
        this.onProgress = onProgress || (() => {});
        this.concurrency = concurrency || CONCURRENCY;
        this.keepPhotos = !!keepPhotos;
        const normalize = !!(frames && (frames.normalize || frames.harmonize));
        // mosaics: the workset's mosaics built once it is converted (api.py TaskWorkset)
        this.frames = {normalize, harmonize: !!(frames && frames.harmonize), mosaics: normalize && !!frames.mosaics};
        this.maxPitch = maxPitch === undefined ? null : maxPitch;
        this.planOptions = !!planOptions;
        const { kept, oblique } = byPitch(photos, pitches || new Map(), this.maxPitch);
        this.thermal = kept.length;     // the photos that go into the task
        // Normalized, the workset leaves the oblique photos out; as is, they are not converted
        this.photos = normalize ? photos : kept;
        this.otherPhotos = (normalize ? [] : oblique).concat(otherPhotos || []);
        this.uploads = normalize ? this.photos.concat(this.otherPhotos.filter(f => /\.jpe?g$/i.test(f.name || ""))) : null;
        this.canceled = false;
        this.unreachable = null;    // why the upload was given up on: the server never answered again
        this.waits = [];            // what ends each wait before a request is sent again
        this.task = null;
        this.dataset = null;
        this.result = {done: 0, total: this.photos.length, converted: [], ignored: [], failed: [], oblique: oblique.length};
    }

    // What onProgress is first given: normalized, the photos are uploaded before anything is converted
    initialProgress(){
        if (this.uploads) return {done: 0, total: this.uploads.length, converted: [], ignored: [], failed: [], uploading: true};
        return Object.assign({}, this.result);
    }

    // Resolves to the result ({task, converted: image names, ignored and failed: [{name, reason}], dataset: its id
    // or null, analysisError}) once the task is committed; rejects with an Error if it could not be (the task, and
    // its dataset, are then removed).
    start(){
        if (this.frames.normalize) return this.startWorkset();
        return this.api.createTask(this.projectId, taskData(this.taskInfo))
            .then(task => {
                this.task = task;
                if (this.keepPhotos) return this.retried(() => this.api.taskDataset(this.projectId, task.id)).then(d => { this.dataset = d.id; });
            })
            .then(() => this.convertAll())
            .then(() => this.checkCanceled())
            .then(() => {
                if (!this.result.converted.length) throw new Error(NO_IMAGES);
                return this.uploadTextFiles();
            })
            .then(() => this.uploadOtherPhotos())
            .then(() => this.checkCanceled())
            .then(() => this.commit())
            .then(task => {
                const result = Object.assign({}, this.result, {task, dataset: this.dataset, analysisError: ""});
                if (!this.dataset) return result;
                // The task is made: a dataset whose analysis could not start is kept, and says so
                return this.api.analyzeDataset(this.dataset).then(() => result,
                    e => Object.assign(result, {analysisError: e.message}));
            })
            .catch(e => this.removeTask().then(() => { throw e; }));
    }

    // Normalized or harmonized: resolves to {task, dataset, workset: its id, done, total} once the photos are on the
    // server and the workset started; the task processes once the workset is converted
    startWorkset(){
        const photos = this.uploads;
        const progress = this.initialProgress();
        return this.api.createTask(this.projectId, taskData(this.taskInfo))
            .then(task => {
                this.task = task;
                return this.retried(() => this.api.taskDataset(this.projectId, task.id));
            })
            .then(d => {
                this.dataset = d.id;
                let chain = Promise.resolve();
                for (let i = 0; i < photos.length; i += DATASET_BATCH){
                    const batch = photos.slice(i, i + DATASET_BATCH);
                    chain = chain.then(() => this.checkCanceled())
                        .then(() => this.retried(() => this.api.uploadToDataset(this.dataset, batch)))
                        .then(() => {
                            progress.done += batch.length;
                            this.report(progress);
                        });
                }
                return chain;
            })
            .then(() => this.checkCanceled())
            .then(() => {
                if (!this.textFiles.length) return null;
                const names = this.photos.map(p => p.name);
                return Promise.all(this.textFiles.map(f => withImagesRenamed(f, names, worksetTiffName)))
                    .then(files => this.retried(() => this.api.uploadFiles(this.projectId, this.task.id, files)));
            })
            .then(() => this.checkCanceled())
            .then(() => this.makeWorkset())
            .then(w => ({task: this.task, dataset: this.dataset, workset: w.id, frames: this.frames, done: progress.done,
                         total: progress.total, thermal: this.thermal, oblique: this.result.oblique, converted: [],
                         ignored: [], failed: []}))
            .catch(e => this.removeTask().then(() => { throw e; }));
    }

    // The task given to WebODM to process. Before it is sent again, the task is asked whether it was: only the answer
    // may have been lost, and committing twice could start it twice
    commit(){
        const send = () => this.api.commit(this.projectId, this.task.id);
        return this.retried(attempt => !attempt ? send() :
            this.api.getTask(this.projectId, this.task.id).then(task => task.partial ? send() : task));
    }

    // The workset, likewise not started twice when only the answer was lost
    makeWorkset(){
        const send = () => this.api.startWorkset(this.projectId, this.task.id,
            Object.assign({}, this.measurement, this.frames, {max_pitch: this.maxPitch}),
            {plan_options: this.planOptions, frames: this.thermal});
        return this.retried(attempt => !attempt ? send() :
            this.api.worksetProgress(this.projectId, this.task.id).catch(e => {
                if (e.status === 404) return send();
                throw e;
            }));
    }

    cancel(){
        this.canceled = true;
        this.waits.slice().forEach(end => end());
    }

    report(progress){
        this.last = progress;
        this.onProgress(Object.assign({}, progress, this.waits.length ? {waiting: true} : {}));
    }

    // A wait before a request is sent again, said in the progress; canceling ends it
    pause(ms){
        return new Promise(resolve => {
            const end = () => {
                clearTimeout(timer);
                this.waits = this.waits.filter(w => w !== end);
                resolve();
            };
            const timer = setTimeout(end, ms);
            this.waits.push(end);
            this.report(this.last || this.initialProgress());
        }).then(() => this.checkCanceled());
    }

    retried(send){
        return retried(send, ms => this.pause(ms));
    }

    checkCanceled(){
        if (this.canceled) throw new Error("Canceled");
    }

    removeTask(){
        const dataset = this.dataset;
        this.dataset = null;
        const removed = dataset ? this.api.removeDataset(dataset).catch(() => {}) : Promise.resolve();
        if (!this.task) return removed;
        const task = this.task;
        this.task = null;
        return removed.then(() => this.api.removeTask(this.projectId, task.id).catch(() => {}));
    }

    convertAll(){
        let next = 0;
        const worker = () => {
            if (this.canceled || this.unreachable || next >= this.photos.length) return Promise.resolve();
            const photo = this.photos[next++];
            const fields = this.dataset ? Object.assign({}, this.measurement, {dataset: this.dataset}) : this.measurement;
            return this.retried(() => this.api.convert(this.projectId, this.task.id, photo, fields))
                .then(res => this.record(photo, res.status, res.reason, res.image), e => this.gone(e).then(gone => {
                    if (gone) this.unreachable = e;
                    else this.record(photo, "failed", e.message);
                }))
                .then(worker);
        };
        const workers = [];
        for (let i = 0; i < Math.min(this.concurrency, this.photos.length); i++) workers.push(worker());
        return Promise.all(workers).then(() => {
            if (!this.unreachable || this.canceled) return;
            throw new Error(`The server can't be reached any more (${this.unreachable.message}), with ${this.result.done} of ` +
                `${this.result.total} photos sent: the task was not made. Check the connection, then start it again.`);
        });
    }

    // Whether a photo failed because the server is gone, not for itself: it doesn't answer a small request either
    gone(e){
        if (!core.unanswered(e.status) || this.canceled) return Promise.resolve(false);
        return this.api.display().then(() => false, err => core.unanswered(err.status));
    }

    record(photo, status, reason, image){
        const r = this.result;
        if (status === "converted") r.converted.push(image || tiffName(photo.name));
        else if (status === "ignored") r.ignored.push({name: photo.name, reason});
        else r.failed.push({name: photo.name, reason: reason || "Unknown error"});
        r.done++;
        this.report(r);
    }

    uploadTextFiles(){
        if (!this.textFiles.length) return Promise.resolve();
        const converted = {};
        this.result.converted.forEach(n => { converted[n] = true; });
        const names = this.photos.map(p => p.name).filter(n => converted[tiffName(n)]);
        return Promise.all(this.textFiles.map(f => withImagesRenamed(f, names)))
            .then(files => this.retried(() => this.api.uploadFiles(this.projectId, this.task.id, files)));
    }

    // The photos that are not converted, into the dataset, a few per request, one request at a time
    uploadOtherPhotos(){
        if (!this.dataset) return Promise.resolve();
        const photos = this.otherPhotos.filter(f => /\.jpe?g$/i.test(f.name || ""));
        const progress = {done: 0, total: photos.length, converted: [], ignored: [], failed: this.result.failed, uploading: true,
                          others: true};
        let chain = Promise.resolve();
        if (photos.length) this.report(progress);
        for (let i = 0; i < photos.length; i += DATASET_BATCH){
            const batch = photos.slice(i, i + DATASET_BATCH);
            chain = chain.then(() => this.checkCanceled())
                .then(() => this.retried(() => this.api.uploadToDataset(this.dataset, batch)))
                .then(() => {
                    progress.done += batch.length;
                    this.report(progress);
                });
        }
        return chain;
    }
}
