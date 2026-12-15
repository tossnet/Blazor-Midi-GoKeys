export function downloadJson(fileName, json) {
    downloadBlob(fileName, new Blob([json], { type: 'application/json' }));
}
export function downloadBlob(fileName, blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function openFilePicker(inputId) {
    document.getElementById(inputId)?.click();
}
