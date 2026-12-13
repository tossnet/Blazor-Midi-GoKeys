export function downloadJson(fileName: string, json: string) {
    downloadBlob(fileName, new Blob([json], { type: 'application/json' }));
}

// Also used by AudioPanel.razor.ts
export function downloadBlob(fileName: string, blob: Blob) {
    const url = URL.createObjectURL(blob);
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
