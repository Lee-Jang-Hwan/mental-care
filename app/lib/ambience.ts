/**
 * 앰비언트 사운드 — 가드된 expo-audio 래퍼 (구 빌드·웹에선 조용히 무시).
 * 사운드는 자가 생성 루프(assets/sounds — 라이선스 무관).
 */
let AudioMod: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  AudioMod = require("expo-audio");
} catch {
  AudioMod = null; // 구 개발빌드 — 기능만 비활성
}

let player: any = null;

export const ambience = {
  available: AudioMod != null,
  play(source: unknown) {
    this.stop();
    if (!AudioMod?.createAudioPlayer) return;
    try {
      player = AudioMod.createAudioPlayer(source);
      player.loop = true;
      player.volume = 0.6;
      player.play();
    } catch {
      player = null;
    }
  },
  stop() {
    try {
      player?.pause?.();
      player?.remove?.();
    } catch {}
    player = null;
  },
};
