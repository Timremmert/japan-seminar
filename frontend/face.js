class FaceController {
  constructor() {
    this.eyeLeft = document.getElementById("eyeLeft");
    this.eyeRight = document.getElementById("eyeRight");
    this.mouth = document.getElementById("mouth");
    this.analyser = null;
    this.dataArray = null;
    this.animating = false;
    this.rafId = null;
    this.blinkTimer = null;
    this.isTalking = false;
  }

  attachToPlayer(audioPlayer) {
    if (!audioPlayer || !audioPlayer.gainNode) return;

    const ctx = audioPlayer.audioContext;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.4;
    this.dataArray = new Uint8Array(this.analyser.frequencyBinCount);

    audioPlayer.gainNode.connect(this.analyser);
    this.analyser.connect(ctx.destination);
  }

  start() {
    this.startBlinkLoop();
    this.startMouthAnimation();
  }

  stop() {
    this.isTalking = false;
    this.mouth.style.transform = "scaleY(1)";
    if (this.blinkTimer) {
      clearTimeout(this.blinkTimer);
      this.blinkTimer = null;
    }
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  startMouthAnimation() {
    const animate = () => {
      if (this.analyser && this.dataArray) {
        this.analyser.getByteFrequencyData(this.dataArray);

        let sum = 0;
        for (let i = 0; i < this.dataArray.length; i++) {
          sum += this.dataArray[i];
        }
        const avg = sum / this.dataArray.length;
        const normalized = Math.min(avg / 80, 1);

        const minScale = 0.4;
        const maxScale = 1.8;
        const scale = minScale + normalized * (maxScale - minScale);
        this.mouth.style.transform = `scaleY(${scale})`;
      }
      this.rafId = requestAnimationFrame(animate);
    };
    animate();
  }

  startBlinkLoop() {
    const blink = () => {
      this.eyeLeft.classList.add("blink");
      this.eyeRight.classList.add("blink");

      setTimeout(() => {
        this.eyeLeft.classList.remove("blink");
        this.eyeRight.classList.remove("blink");
      }, 120);

      const nextBlink = 2000 + Math.random() * 4000;
      this.blinkTimer = setTimeout(blink, nextBlink);
    };

    const nextBlink = 1000 + Math.random() * 3000;
    this.blinkTimer = setTimeout(blink, nextBlink);
  }
}

window.FaceController = FaceController;
