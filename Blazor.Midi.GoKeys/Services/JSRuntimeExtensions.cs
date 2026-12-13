using Microsoft.JSInterop;

namespace Blazor.Midi.GoKeys.Services;

public static class JSRuntimeExtensions
{
    /// <summary>
    /// Asks again until the name is accepted, or the user cancels.
    /// </summary>
    /// <param name="apply">Returns the error, or null when the name is accepted</param>
    public static void AskName(this IJSInProcessRuntime js, string message, string name, Func<string, string?> apply)
    {
        string? error = null;

        do
        {
            var answer = js.Invoke<string?>("prompt", error is null ? message : $"{error}\n{message}", name);
            if (answer is null) return;

            name = answer;
            error = apply(name);
        }
        while (error is not null);
    }
}
