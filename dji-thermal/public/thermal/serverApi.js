// The server calls of a thermal task's upload, with jQuery (WebODM's, which sends Django's CSRF token): WebODM's
// task API and the plugin's (api.py). Each returns a promise that rejects with an Error saying what went wrong.
import $ from 'jquery';

const PLUGIN_API = "/api/plugins/dji-thermal";

// How long a request sending files may take before it is given up on (and sent again, see upload.js): a base, plus
// their size at a slow connection's speed (two photos share it, upload.js CONCURRENCY), as the Analyzer's own upload. A request dropped on the way (browser, WSL
// relay, Docker proxy) would otherwise wait forever.
const TIMEOUT_BASE_MS = 30000;
const TIMEOUT_BYTES_PER_MS = 64;      // 64 KB/s
export function filesTimeout(files){
    return TIMEOUT_BASE_MS + Math.round(files.reduce((s, f) => s + (f.size || 0), 0) / TIMEOUT_BYTES_PER_MS);
}

// How long any other request may take: none may hold the upload for good (nor its Cancel, which waits for the one sent)
const TIMEOUT_MS = 60000;

function errorOf(xhr, textStatus){
    const json = xhr && xhr.responseJSON;
    let message = "";
    if (json){
        if (typeof json === "string") message = json;
        else if (json.detail) message = json.detail;
        else if (Array.isArray(json)) message = json.join(" ");
        else message = JSON.stringify(json);
    }
    const error = new Error(message || (xhr && xhr.status ? `${xhr.status} ${xhr.statusText}` :
        textStatus === "timeout" ? "The server did not answer in time" : "Cannot reach the server"));
    error.status = xhr && xhr.status;
    return error;
}

function request(options){
    return new Promise((resolve, reject) => {
        $.ajax(Object.assign({timeout: TIMEOUT_MS}, options)).done(resolve).fail((xhr, textStatus) => reject(errorOf(xhr, textStatus)));
    });
}

function postForm(url, fields, files){
    const form = new FormData();
    Object.keys(fields).forEach(k => form.append(k, fields[k]));
    files.forEach(f => form.append("images", f, f.name));
    return request({url, type: "POST", data: form, processData: false, contentType: false, dataType: "json",
                    timeout: filesTimeout(files)});
}

const tasksUrl = projectId => `/api/projects/${projectId}/tasks/`;

export default {
    describe: photo => postForm(`${PLUGIN_API}/describe`, {}, [photo]),

    display: () => request({url: `${PLUGIN_API}/display`, type: "GET", dataType: "json"}),

    createTask: (projectId, data) => request({
        url: tasksUrl(projectId), type: "POST", contentType: "application/json", data: JSON.stringify(data),
        dataType: "json"
    }),

    convert: (projectId, taskId, photo, measurement) =>
        postForm(`${PLUGIN_API}/projects/${projectId}/tasks/${taskId}/convert`, measurement, [photo]),

    uploadFiles: (projectId, taskId, files) => postForm(`${tasksUrl(projectId)}${taskId}/upload/`, {}, files),

    commit: (projectId, taskId) => request({url: `${tasksUrl(projectId)}${taskId}/commit/`, type: "POST", dataType: "json"}),

    getTask: (projectId, taskId) => request({url: `${tasksUrl(projectId)}${taskId}/`, type: "GET", dataType: "json"}),

    removeTask: (projectId, taskId) => request({url: `${tasksUrl(projectId)}${taskId}/remove/`, type: "POST"}),

    taskDataset: (projectId, taskId) =>
        request({url: `${PLUGIN_API}/projects/${projectId}/tasks/${taskId}/dataset`, type: "POST", dataType: "json"}),

    uploadToDataset: (datasetId, files) => postForm(`${PLUGIN_API}/datasets/${datasetId}/upload`, {}, files),

    analyzeDataset: datasetId => request({url: `${PLUGIN_API}/datasets/${datasetId}/analyze`, type: "POST", dataType: "json"}),

    // more: {plan_options, frames} (api.py TaskWorkset)
    startWorkset: (projectId, taskId, settings, more) => request({
        url: `${PLUGIN_API}/projects/${projectId}/tasks/${taskId}/workset`, type: "POST", contentType: "application/json",
        data: JSON.stringify(Object.assign({settings}, more)), dataType: "json"
    }),

    worksetProgress: (projectId, taskId) =>
        request({url: `${PLUGIN_API}/projects/${projectId}/tasks/${taskId}/workset`, type: "GET", dataType: "json"}),

    startWorksetTask: (projectId, taskId) =>
        request({url: `${PLUGIN_API}/projects/${projectId}/tasks/${taskId}/workset/start`, type: "POST", dataType: "json"}),

    removeDataset: datasetId => request({url: `${PLUGIN_API}/datasets/${datasetId}`, type: "DELETE"})
};
