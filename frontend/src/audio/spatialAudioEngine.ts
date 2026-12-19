/**
 * EchoSTEM Spatial-Audio DSP Engine (Native Web Audio API)
 * - Stereo panning mapped to normalized X coordinates [-0.95, +0.95]
 * - Logarithmic pitch sonification for 2D Physics/Math curves (220 Hz - 880 Hz)
 * - Tactile earcons for landmarks (roots, vertices), boundaries, and low-confidence flags
 */

import type { PlotPoint, PlotSeries } from '../types/stem';

class SpatialAudioEngine {
  private ctx: AudioContext | null = null;
  private sweepCancelToken = 0;
  private sweepSources = new Set<AudioScheduledSourceNode>();
  public spatialEnabled = true;

  private trackSweepSource(node: AudioScheduledSourceNode): void {
    this.sweepSources.add(node);
    node.onended = () => this.sweepSources.delete(node);
  }

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public xToPan(normX: number): number {
    if (!this.spatialEnabled) return 0;
    return Math.max(-0.95, Math.min(0.95, normX * 2 - 1));
  }

  public yToFreq(y: number, yMin: number, yMax: number): number {
    const span = Math.max(1e-6, yMax - yMin);
    const norm = Math.max(0, Math.min(1, (y - yMin) / span));
    // Two clean octaves: 220 Hz (A3) -> 880 Hz (A5)
    return 220 * Math.pow(2, norm * 2);
  }

  /**
   * Play a gentle stereo-panned arrival tone when entering a diagram node.
   * Vertical position slightly modulates pitch (higher on page = higher pitch).
   */
  public playNodeEarcon(normX: number, normY: number, needsReview = false): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const pan = this.xToPan(normX);
    // Top of page (y=0) -> higher note (620 Hz), bottom (y=1) -> lower note (280 Hz)
    const baseFreq = 280 + (1 - Math.max(0, Math.min(1, normY))) * 340;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();

    osc.type = needsReview ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    panner.pan.setValueAtTime(pan, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.24);

    if (needsReview) {
      // Secondary caution ping alerting learner of teacher-review flag
      const warnOsc = ctx.createOscillator();
      const warnGain = ctx.createGain();
      warnOsc.type = 'sine';
      warnOsc.frequency.setValueAtTime(740, now + 0.14);
      warnGain.gain.setValueAtTime(0.001, now + 0.14);
      warnGain.gain.exponentialRampToValueAtTime(0.12, now + 0.16);
      warnGain.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
      warnOsc.connect(warnGain);
      warnGain.connect(panner);
      warnOsc.start(now + 0.14);
      warnOsc.stop(now + 0.32);
    }
  }

  /**
   * Play a muted low tactile thud when user hits a navigation boundary.
   */
  public playBoundaryThud(): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.09);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  private playNegativeHush(pan: number, startTime: number, dur: number, trackSweep = false): void {
    // Desmos Audio Trace-inspired soft band-passed noise signaling y < 0 (below x-axis)
    const ctx = this.ensureContext();
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.25;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    if (trackSweep) this.trackSweepSource(src);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, startTime);
    filter.Q.setValueAtTime(1.8, startTime);

    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(0.075, startTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + dur + 0.02);
  }

  /**
   * Stereo & Pitch calibration test (inspired by chart2music / MAIDR onboarding).
   */
  public async playStereoCalibration(): Promise<void> {
    const cues: Array<[number, number]> = [
      [0.05, 440], // Left ear
      [0.5, 440],  // Center
      [0.95, 440], // Right ear
    ];
    for (const [normX, freq] of cues) {
      const ctx = this.ensureContext();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      panner.pan.setValueAtTime(this.xToPan(normX), now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(panner);
      panner.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);
      await new Promise((r) => setTimeout(r, 340));
    }
  }

  /**
   * Play a stereo-panned pitch tone for a single 2D plot coordinate point,
   * plus a Desmos-inspired soft hush when y < 0, and distinct landmark chimes.
   */
  public playPlotPoint(plot: PlotSeries, point: PlotPoint, durationSec = 0.26): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const xSpan = Math.max(1e-6, plot.x_axis.max - plot.x_axis.min);
    const normX = (point.x - plot.x_axis.min) / xSpan;
    const pan = this.xToPan(normX);
    const freq = this.yToFreq(point.y, plot.y_axis.min, plot.y_axis.max);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    panner.pan.setValueAtTime(pan, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);

    // Acoustic cue when curve drops below x-axis (y < 0)
    if (point.y < 0) {
      this.playNegativeHush(pan, now, durationSec);
    }

    // Distinct landmark chimes
    if (point.landmark_kind === 'root') {
      this.playChime(1046.5, pan, now + 0.06, 0.16); // C6 root chime
      this.playChime(1318.5, pan, now + 0.14, 0.18); // E6 double chime
    } else if (point.landmark_kind === 'vertex_min' || point.landmark_kind === 'vertex_max') {
      this.playChime(freq * 1.5, pan, now + 0.08, 0.22); // Harmonic 5th bell
    }
  }

  private playChime(freq: number, pan: number, startTime: number, dur: number, trackSweep = false): void {
    const ctx = this.ensureContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    panner.pan.setValueAtTime(pan, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(0.16, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(gain);
    gain.connect(panner);
    panner.connect(ctx.destination);
    if (trackSweep) this.trackSweepSource(osc);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  /**
   * Sweep across an entire 2D curve with continuous single-oscillator Desmos-style
   * pitch & stereo ramps, keeping the visual highlight in sync with the ear.
   */
  public async playPlotSweep(
    plot: PlotSeries,
    onPointIndex?: (index: number) => void
  ): Promise<void> {
    this.stopSweep();
    if (plot.points.length === 0) return;
    const token = ++this.sweepCancelToken;
    const ctx = this.ensureContext();
    const startTime = ctx.currentTime + 0.03;
    const stepSec = Math.max(0.14, Math.min(0.28, 2.6 / Math.max(1, plot.points.length)));
    const xSpan = Math.max(1e-6, plot.x_axis.max - plot.x_axis.min);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    osc.type = 'triangle';
    const first = plot.points[0];
    osc.frequency.setValueAtTime(this.yToFreq(first.y, plot.y_axis.min, plot.y_axis.max), startTime);
    panner.pan.setValueAtTime(this.xToPan((first.x - plot.x_axis.min) / xSpan), startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(0.18, startTime + 0.04);

    for (let i = 0; i < plot.points.length; i++) {
      const pt = plot.points[i];
      const t = startTime + i * stepSec;
      const pan = this.xToPan((pt.x - plot.x_axis.min) / xSpan);
      const freq = this.yToFreq(pt.y, plot.y_axis.min, plot.y_axis.max);
      osc.frequency.linearRampToValueAtTime(freq, t);
      panner.pan.linearRampToValueAtTime(pan, t);

      if (pt.y < 0) {
        this.playNegativeHush(pan, t, stepSec * 0.95, true);
      }
      if (pt.landmark_kind === 'root') {
        this.playChime(1046.5, pan, t, 0.14, true);
        this.playChime(1318.5, pan, t + 0.08, 0.16, true);
      } else if (pt.landmark_kind === 'vertex_min' || pt.landmark_kind === 'vertex_max') {
        this.playChime(freq * 1.5, pan, t, 0.2, true);
      }
    }

    const endTime = startTime + (plot.points.length - 1) * stepSec + 0.18;
    gain.gain.setValueAtTime(0.18, endTime - 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, endTime);

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(ctx.destination);
    this.trackSweepSource(osc);
    osc.start(startTime);
    osc.stop(endTime + 0.02);

    for (let i = 0; i < plot.points.length; i++) {
      if (token !== this.sweepCancelToken) return;
      onPointIndex?.(i);
      await new Promise((r) => setTimeout(r, stepSec * 1000));
    }
  }

  public stopSweep(): void {
    this.sweepCancelToken++;
    for (const node of this.sweepSources) {
      try {
        node.stop();
      } catch {
        // already stopped
      }
    }
    this.sweepSources.clear();
  }

  /**
   * Play a crisp tree-depth tone for EquationTree AST navigation.
   */
  public playTreeStep(depth: number): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const freq = 320 + Math.min(depth, 6) * 75;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }
}

export const spatialAudio = new SpatialAudioEngine();
