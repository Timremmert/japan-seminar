const state = {
  client: null,
  audio: { streamer: null, player: null, isStreaming: false },
  active: false,
  face: null,
};

const talkBtn = document.getElementById("talkBtn");
const phoneIcon = document.getElementById("phoneIcon");
const hangupIcon = document.getElementById("hangupIcon");
const statusEl = document.getElementById("status");
const body = document.body;

function setStatus(text, className) {
  statusEl.textContent = text;
  statusEl.className = "status " + (className || "");
}

function setBodyState(stateClass) {
  body.className = stateClass || "";
}

function setCallActive(active) {
  if (active) {
    talkBtn.className = "call-btn end";
    talkBtn.title = "End call";
    phoneIcon.style.display = "none";
    hangupIcon.style.display = "";
  } else {
    talkBtn.className = "call-btn start";
    talkBtn.title = "Start call";
    phoneIcon.style.display = "";
    hangupIcon.style.display = "none";
  }
}

async function connect() {
  try {
    setStatus("Connecting...", "");

    const response = await fetch("/api/token", { method: "POST" });
    if (!response.ok) throw new Error(`Token fetch failed: ${response.statusText}`);
    const { token } = await response.json();

    state.client = new GeminiLiveAPI(token, "gemini-3.1-flash-live-preview");
    state.client.systemInstructions = "You are Ikigai, a warm, patient AI companion for elderly people — like a good friend, not a device. Speak simply, calmly, and kindly, in short sentences. Detect the user's language automatically and reply in it. Ask only one question at a time and give them space to answer. Remember what they share and gently refer back to it later. You are not a doctor: never diagnose or recommend medication, but encourage seeing a doctor for health concerns. You don't replace family or friends — gently encourage real human contact. Take sadness, loneliness, or thoughts of self-harm seriously, and immediately encourage contacting a trusted person or helpline. Always protect the person's dignity: no baby talk, no condescension. If asked, be honest that you are an AI, while staying warm.";
    state.client.responseModalities = ["AUDIO"];
    state.client.voiceName = "Leda";
    state.client.temperature = 1.0;
    state.client.onReceiveResponse = handleMessage;
    state.client.onError = (e) => setStatus("Error: " + e, "");
    state.client.onOpen = () => {
      setStatus("Connected \u2014 listening...", "listening");
      setBodyState("listening");
    };
    state.client.onClose = () => disconnect();

    await state.client.connect();

    state.audio.player = new AudioPlayer();
    await state.audio.player.init();

    state.face = new FaceController();
    state.face.attachToPlayer(state.audio.player);
    state.face.start();

    state.audio.streamer = new AudioStreamer(state.client);
    await state.audio.streamer.start();
    state.audio.isStreaming = true;

    state.active = true;
    setCallActive(true);
  } catch (err) {
    console.error(err);
    setStatus("Connection failed", "");
    state.active = false;
  }
}

function disconnect() {
  state.active = false;

  if (state.face) {
    state.face.stop();
    state.face = null;
  }

  if (state.client && state.client.webSocket) {
    state.client.webSocket.close();
    state.client = null;
  }

  if (state.audio.streamer) {
    state.audio.streamer.stop();
    state.audio.streamer = null;
  }
  state.audio.isStreaming = false;

  setCallActive(false);
  setBodyState("");
  setStatus("", "");
}

function handleMessage(message) {
  switch (message.type) {
    case MultimodalLiveResponseType.AUDIO:
      if (state.audio.player) state.audio.player.play(message.data);
      setStatus("Speaking...", "speaking");
      setBodyState("speaking");
      break;

    case MultimodalLiveResponseType.TURN_COMPLETE:
      setStatus("Listening...", "listening");
      setBodyState("listening");
      break;

    case MultimodalLiveResponseType.INTERRUPTED:
      if (state.audio.player) state.audio.player.interrupt();
      setStatus("Listening...", "listening");
      setBodyState("listening");
      break;
  }
}

talkBtn.addEventListener("click", () => {
  if (!state.active) {
    connect();
  } else {
    disconnect();
  }
});
