# 🎹 Roland GO:KEYS 3/5 Web MIDI Controller & Sequencer (Blazor)

**Blazor-Midi-GoKeys** is an interactive web application built with **Blazor WebAssembly** that allows you to **connect, visualize, and interact with the Roland Go:Keys 3/5 musical keyboard**.

This app demonstrates how Blazor can be used to **handle MIDI devices directly in the browser**, combining the power of **C#**, **WebAssembly**, and the **Web MIDI API**.

---
[<img width="872" height="434" alt="image" src="https://github.com/user-attachments/assets/6eb09581-1bfe-4735-98c7-802d42cf9070" />](https://tossnet.github.io/Blazor-Midi-GoKeys/)

## ✨ Main Features

- 🎹 Browse 1,200+ Roland GO:KEYS tones, with search and category filter
- ⚡ Quick buttons: piano, strings, synth, drums, organ, bass...
- ⏺️ Capture the notes you play in a tracker view and play them back
- 🖱️ On-screen keyboard (mouse and touch)
- 🎨 Five colors to match your GO:KEYS: blue, cyan, black, red, white (press **f4**)
- 🌐 Web MIDI, 100% client-side, no backend

---

## ⭐ Tone lists

Press **f3** to show your tone lists in place of the piano, and **f3** again to go back to the piano:
- create as many lists as you want, then press **f1** and use **+** to add tones to the active list,
- reorder the tones, and use **prev** / **next** to go through them while playing. Choosing a tone from a list is silent.

Lists and color are saved in your browser. Press **f4** to download the configuration as a file, or to load one: it replaces the current configuration.

---

## 🚀 Live Demo
> [https://tossnet.github.io/Blazor-Midi-GoKeys/](https://tossnet.github.io/Blazor-Midi-GoKeys/)

---

## 🎮 Demo mode (no keyboard required)

Press the **demo** button, below the power button, to try the app as if a Go:Keys were connected:
- outgoing MIDI messages are logged to the browser console (no sound is produced),
- clicking the on-screen piano also simulates a note received from the keyboard.

Press **demo** again, or the power button, to leave the demo.

---

## 🧠 Project Goals

This project is designed for:
- **.NET / Blazor developers** interested in experimenting with the **Web MIDI API**,  
  - use of the synchronous JS interface
  - use of dynamic components
- **Musicians and makers** who want to build their own browser-based MIDI interfaces, 
- **Educational and non-commercial** purposes.  

---

## 🙏 Inspiration

This project was inspired by the excellent work of  
👉 [pianosnake/roland-go-keys](https://github.com/pianosnake/roland-go-keys).  

---

## 🪪 License

This project is licensed under the  
**Creative Commons Attribution-NonCommercial 4.0 International License (CC BY-NC 4.0)**.  

You are free to share and adapt the code **for non-commercial purposes**, provided that proper credit is given.  

📄 See the [LICENSE](./LICENSE) file for details.  
🔗 https://creativecommons.org/licenses/by-nc/4.0/

---

## ⚠️ Disclaimer

This project is **not affiliated with or endorsed by Roland Corporation**.  
“Roland” and “GO:KEYS” are trademarks of Roland Corporation.  
This software is an independent, open-source project for educational and experimental use.

---

## 🔖 Tags & Keywords

**Keywords:** Blazor, MIDI, Web MIDI API, Synth, Roland GO:KEYS, C#, WebAssembly, Music Tech, Audio Visualizer, Non-Commercial, Open Source

---

> _Developed with ❤️ using Blazor — for music, code, and keyboard enthusiasts._
