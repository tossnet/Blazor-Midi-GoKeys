using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Services;

public class SampleService(IJSInProcessRuntime js) : ISampleService
{
    private List<Sample> _samples = [];
    private IJSInProcessObjectReference? _jsModule;

    public IReadOnlyList<Sample> Samples => _samples;

    public string? Error { get; private set; }

    public event Action? Changed;

    public Task InitializeAsync() => ExecuteAsync("The samples could not be read.", async module =>
        _samples = await module.InvokeAsync<List<Sample>>("loadSamples"));

    public Sample? Find(string? id) => _samples.Find(s => s.Id == id);

    public string? CheckName(string name, Sample? renamed = null)
    {
        name = name.Trim();
        if (name.Length == 0) return "The name cannot be empty.";

        var existing = _samples.Find(s => string.Equals(s.Name, name, StringComparison.OrdinalIgnoreCase));
        return existing is null || existing.Id == renamed?.Id ? null : $"A sample named '{existing.Name}' already exists.";
    }

    public void Add(Sample sample)
    {
        _samples.Add(sample);
        Changed?.Invoke();
    }

    public async Task<bool> ImportAsync(Sample sample, byte[] audio, double sampleRate)
    {
        await ExecuteAsync("The sample could not be saved.", async module =>
        {
            await module.InvokeVoidAsync("importSample", sample, audio, sampleRate);
            _samples.Add(sample);
        });

        return Error is null;
    }

    public async Task<bool> ImportFromFileAsync(Sample sample, string fileSampleId)
    {
        var isImported = false;
        await ExecuteAsync("The sample could not be saved.", async module =>
        {
            isImported = await module.InvokeAsync<bool>("importFileSample", fileSampleId, sample);
            if (isImported)
            {
                _samples.Add(sample);
            }
        });

        return isImported && Error is null;
    }

    public async Task ExportSongFileAsync(string fileName, string json)
        => await (await GetModuleAsync()).InvokeVoidAsync("exportSongFile", fileName, json);

    public async Task<SongFileRead> ReadSongFileAsync(string inputId)
        => await (await GetModuleAsync()).InvokeAsync<SongFileRead>("readSongFile", inputId);

    public void ClearPendingAudio() => _jsModule?.InvokeVoid("clearPendingAudio");

    public Task UpdateAsync(Sample sample) => ExecuteAsync("The sample could not be saved.", async module =>
    {
        // The module can move the loop a little
        var saved = await module.InvokeAsync<Sample>("updateSample", sample);
        _samples[_samples.FindIndex(s => s.Id == sample.Id)] = saved;
    });

    public Task DeleteAsync(Sample sample) => ExecuteAsync("The sample could not be deleted.", async module =>
    {
        await module.InvokeVoidAsync("deleteSample", sample.Id);
        _samples.RemoveAll(s => s.Id == sample.Id);
    });

    public Task PlayAsync(Sample sample) => ExecuteAsync("The sample could not be played.", async module =>
        await module.InvokeVoidAsync("previewSample", sample.Id, sample.RootKey, 127));

    private async Task<IJSInProcessObjectReference> GetModuleAsync()
        => _jsModule ??= await js.InvokeAsync<IJSInProcessObjectReference>("import", "./Pages/Panels/SampleList.razor.js");

    private async Task ExecuteAsync(string error, Func<IJSInProcessObjectReference, Task> action)
    {
        try
        {
            await action(await GetModuleAsync());
            Error = null;
        }
        catch (JSException ex)
        {
            Error = error;
            Console.WriteLine($"{error} {ex.Message}");
        }

        Changed?.Invoke();
    }
}
