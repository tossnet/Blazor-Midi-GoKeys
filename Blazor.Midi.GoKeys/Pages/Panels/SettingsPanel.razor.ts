export function downloadJson(fileName: string, json: string) {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    // Let the browser start the download first
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function openFilePicker(inputId: string) {
    document.getElementById(inputId)?.click();
}
