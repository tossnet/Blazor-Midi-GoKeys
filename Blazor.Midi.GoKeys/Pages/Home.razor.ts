let midiAccess = null;
let output = null;
const instrumentName = ['go:keys', 'roland', 'bluetooth'];
let dotNetHelper = null;
let isSimulated = false;

export function setOnStateChangeCallback(dotnetRef) {
    dotNetHelper = dotnetRef;
}

export async function connectMIDI() {
    if (!navigator.requestMIDIAccess) {
        alert('Web MIDI API not supported in this browser.');
        return false;
    }

    midiAccess = await navigator.requestMIDIAccess();


    if (midiAccess) {
        midiAccess.onstatechange = (event) => {
            const eventPort = event?.port;
            if (eventPort) {
                console.log(eventPort.name, eventPort.manufacturer, eventPort.state);
                if (dotNetHelper) {
                    dotNetHelper.invokeMethodAsync('OnMidiStateChanged', eventPort.state, eventPort.name || 'Unknown Device');
                }
                if (output && eventPort.id === output.id && eventPort.state === 'disconnected') {
                    output = null;
                    console.log('🎹 Active MIDI output was disconnected');
                }
            }
        };

        // Keeping track of MIDI inputs
        midiAccess.inputs.forEach((input) => {
            console.log('🎹 Listening to MIDI input:', input.name);
            input.onmidimessage = (message) => {
                manageMIDIMessage(message);
            };
        });

        listenPianoKeys();
    }
    midiAccess.outputs.forEach((out) => {
        console.info('🎹 output', out && out.name);
        const outName = out?.name;
        if (outName && instrumentName.some(name => outName.toLowerCase().includes(name))) {
            output = out;
        }
    });
    if (!output) {
        alert(`Not found any of: ${instrumentName.join(', ')}.`);
        return false;
    }
    return true;
}

// Demo mode: fake a connected keyboard, outgoing messages are only logged
export function connectSimulatedMIDI() {
    output = {
        id: 'simulated',
        name: 'GO:KEYS (demo)',
        // Log when the message is due, as a real output would send it
        send: (data: number[], timestamp: number = 0) => setTimeout(
            () => console.log('🎹 [demo] send', data.map(b => b.toString(16).padStart(2, '0')).join(' ')),
            Math.max(0, timestamp - performance.now())),
        close: async () => { }
    };
    isSimulated = true;
    listenPianoKeys();
    return true;
}

// The handler reference is stable, so reconnecting does not register it twice
function listenPianoKeys() {
    ['touchstart', 'mousedown'].forEach(eventType => {
        document.addEventListener(eventType, handlePianoKeyInteraction);
    });
}

function handlePianoKeyInteraction(event: Event) {
    const target = event.target as HTMLElement;
    if (target && target.classList.contains('piano-key')) {
        const note = target.dataset?.note;
        if (note && output) {
            console.log(`🎹 Piano key ${event.type}: ${note}`);
            const midiNote = noteNameToMidi(note, 4);
            playNote(midiNote, 100, 1000);

            if (isSimulated) {
                // Act as if the note was also played on the physical keyboard
                manageMIDIMessage({ data: [0x90, midiNote, 100] });
            }
        }
    }
}

export async function disconnectMIDI() {
    try {
        isSimulated = false;
        if (output) {
            await output.close();
            output = null;
            console.log('🎹 MIDI output disconnected');
        }
        if (midiAccess) {
            midiAccess.inputs.forEach((input) => {
                input.close();
            });
            midiAccess.outputs.forEach((output) => {
                output.close();
            });
            midiAccess.onstatechange = null;
            midiAccess = null;
            console.log('🎹 MIDI access disconnected');
        }
        return false;
    }
    catch (error) {
        console.error('🎹 Error disconnecting MIDI:', error);
        return true;
    }
}

export function sendProgramChange(channel, msb, lsb, pc, playPreview = true) {
    if (!output)
        return;

    console.log(`🎹 PC to channel ${channel}: MSB=${msb}, LSB=${lsb}, PC=${pc}`);

    const ch = Math.max(1, Math.min(channel, 16)) - 1;
    const msbVal = Math.max(0, Math.min(msb, 127));
    const lsbVal = Math.max(0, Math.min(lsb, 127));
    const pcVal = Math.max(1, Math.min(pc, 128)) - 1;

    output.send([0xB0 | ch, 0x00, msbVal]);
    output.send([0xB0 | ch, 0x20, lsbVal]);
    output.send([0xC0 | ch, pcVal]);

    if (!playPreview)
        return;

    //Play sample :
    //0x90 + 3 pour le canal 4
    const notes = [48, 55, 60]; // DO SOL DO
    const velocity = 40; // Volume (velocity) between 0 and 127
    const duration = 40;

    //// Send "Note On" messages for all three notes
    //notes.forEach((note) => {
    //    const noteOnMessage = [0x93, note, velocity]; // Channel 1, note, velocity
    //    output.send(noteOnMessage);
    //});

    //// Stop the notes after 1 second with "Note Off" messages
    //setTimeout(() => {
    //    notes.forEach((note) => {
    //        const noteOffMessage = [0x83, note, 0]; // Channel 1, note, velocity 0
    //        output.send(noteOffMessage);
    //    });
    //}, duration);

    const playNote = (note, delay) => {
        setTimeout(() => {

            output.send([0x93, note, velocity]);

            setTimeout(() => {
                output.send([0x83, note, 0]);
            }, duration);
        }, delay);
    };

    // Jouer les notes successivement avec des délais
    notes.forEach((note, index) => {
        playNote(note, index * (duration + 100)); // Ajouter un délai entre les notes
    });
}

// Function to handle incoming MIDI messages
function manageMIDIMessage(message) {
    const [status, key, velocity] = message.data;

    // Check if the message is a "Note On" event (key pressed)
    if (status >= 144 && status < 160) {
        console.log(`🎹 Key pressed: ${key}, Velocity: ${velocity}`);

        if (dotNetHelper) {
            dotNetHelper.invokeMethodAsync('OnMidiKeyPress', key, velocity || 'Unknown Device');
        }
    }

    // Check if the message is a "Note Off" event (key released)
    if (status >= 128 && status < 144) {
        console.log(`🎹 Key released: ${key}`);
    }
}

// startTime is a performance.now() timestamp: the browser schedules the messages itself, more precisely than setTimeout
function playNote(note = 60, velocity = 127, duration = 500, startTime = performance.now()) {

    // Exemple : vibrato rate légèrement augmenté sur le canal 4
    //output.send([0xB3, 0x4C, 0x50]); // 0x50 = 80 décimal > 0x40 → augmente le vibrato

    // example résonance :
    //output.send([0xB3, 0x47, 0x50]); // +16 au-dessus du neutre

    // Note on: [0x9n, note, velocity]
    output.send([0x93, note, velocity], startTime); // 0x93 = Note On, channel 4

    // Note off after `duration` milliseconds
    output.send([0x83, note, 0], startTime + duration); // 0x8n = Note Off
}

// Fonction pour convertir le nom de note en numéro MIDI
// Un suffixe donne le rang de l'octave sur le clavier affiché : 'C' = 1re octave, 'C2' = 2e octave
function noteNameToMidi(noteName: string, octave: number = 4): number {
    const noteMap: { [key: string]: number } = {
        'C': 0,
        'C#': 1,
        'D': 2,
        'D#': 3,
        'E': 4,
        'F': 5,
        'F#': 6,
        'G': 7,
        'G#': 8,
        'A': 9,
        'A#': 10,
        'B': 11
    };

    const [, name, rank] = noteName.toUpperCase().match(/^([A-G]#?)(\d*)$/) ?? [];
    const noteValue = noteMap[name];
    if (noteValue === undefined) {
        console.warn(`🎹 Note inconnue: ${noteName}`);
        return 60; // C4 par défaut
    }

    const octaveOffset = rank ? Number(rank) - 1 : 0;
    return (octave + octaveOffset + 1) * 12 + noteValue;
}

export function playSequence(notes: any[], noteDuration: number = 500, tempo: number = 50) {
    console.log('🎹 playSequence called with:', {
        notes: notes,
        notesLength: notes?.length || 0,
        noteDuration: noteDuration,
        tempo: tempo,
        outputAvailable: !!output
    });

    if (!output)
        return;

    let currentTime = performance.now();

    notes.forEach((note) => {
        const velocity = note.velocity || 127; // Support both cases with default

        playNote(note.key, velocity, noteDuration, currentTime);

        currentTime += noteDuration + tempo;
    });
}