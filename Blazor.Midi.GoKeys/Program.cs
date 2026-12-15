using Blazor.Midi.GoKeys;
using Blazor.Midi.GoKeys.Services;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.AspNetCore.Components.WebAssembly.Hosting;
using Microsoft.JSInterop;

var builder = WebAssemblyHostBuilder.CreateDefault(args);
builder.RootComponents.Add<App>("#app");
builder.RootComponents.Add<HeadOutlet>("head::after");

builder.Services.AddScoped(sp => new HttpClient { BaseAddress = new Uri(builder.HostEnvironment.BaseAddress) });

builder.Services.AddSingleton(serviceProvider => (IJSInProcessRuntime)serviceProvider.GetRequiredService<IJSRuntime>());

builder.Services.AddScoped<IToneService, ToneService>();
builder.Services.AddScoped<IAppConfigService, AppConfigService>();
builder.Services.AddScoped<IToneListService, ToneListService>();
builder.Services.AddScoped<ISampleService, SampleService>();
builder.Services.AddScoped<IPatternService, PatternService>();
builder.Services.AddScoped<ISongService, SongService>();
builder.Services.AddScoped<IModuleService, ModuleService>();
builder.Services.AddScoped<ISongFileService, SongFileService>();
builder.Services.AddScoped<IPatternEditorService, PatternEditorService>();
builder.Services.AddScoped<IPatternTransportService, PatternTransportService>();

await builder.Build().RunAsync();
