namespace Blazor.Midi.GoKeys.Services;

public static class FreeName
{
    /// <summary>
    /// The name itself if it is free, otherwise "name (2)", "name (3)"...
    /// </summary>
    public static string Get(string name, Func<string, bool> isUsed)
    {
        var freeName = name;
        for (var i = 2; isUsed(freeName); i++)
        {
            freeName = $"{name} ({i})";
        }

        return freeName;
    }
}
