import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  EyeOff,
  Flag,
  Play,
  RotateCcw,
  Square,
} from 'lucide-react';
import type { LanguageCode, PlotSeries } from '../types/stem';
import { spatialAudio } from '../audio/spatialAudioEngine';
import { speechEngine } from '../audio/speechEngine';

interface PlotExplorerProps {
  plot: PlotSeries;
  language: LanguageCode;
  curtainMode: boolean;
  focusedPointIdx: number;
  onFocusPoint: (idx: number) => void;
  onAnnounce: (msg: string) => void;
}

export const PlotExplorer: React.FC<PlotExplorerProps> = ({
  plot,
  language,
  curtainMode,
  focusedPointIdx,
  onFocusPoint,
  onAnnounce,
}) => {
  const [sweeping, setSweeping] = useState(false);

  const safeIdx = Math.max(0, Math.min(focusedPointIdx, plot.points.length - 1));
  const activePoint = plot.points[safeIdx];

  const landmarkIndices = useMemo(
    () =>
      plot.points
        .map((p, idx) => (p.landmark ? idx : -1))
        .filter((idx) => idx >= 0),
    [plot.points]
  );

  const speakPoint = (idx: number) => {
    const pt = plot.points[idx];
    const xSpan = Math.max(1e-6, plot.x_axis.max - plot.x_axis.min);
    const normX = (pt.x - plot.x_axis.min) / xSpan;
    spatialAudio.playPlotPoint(plot, pt);

    const xUnit = plot.x_axis.unit ? ` ${plot.x_axis.unit}` : '';
    const yUnit = plot.y_axis.unit ? ` ${plot.y_axis.unit}` : '';
    const landmarkNote = pt.landmark ? ` Landmark: ${pt.landmark[language]}.` : '';
    const spoken =
      language === 'hi'
        ? `बिंदु ${idx + 1}: ${plot.x_axis.label.hi} बराबर ${pt.x}${xUnit}, ${plot.y_axis.label.hi} बराबर ${pt.y}${yUnit}।${pt.landmark ? ' मुख्य बिंदु: ' + pt.landmark.hi : ''}`
        : `Point ${idx + 1}: ${plot.x_axis.label.en} = ${pt.x}${xUnit}, ${plot.y_axis.label.en} = ${pt.y}${yUnit}.${landmarkNote}`;

    onAnnounce(spoken);
    speechEngine.speak(spoken, language, normX);
  };

  const stepPoint = (delta: number) => {
    const next = safeIdx + delta;
    if (next < 0 || next >= plot.points.length) {
      spatialAudio.playBoundaryThud();
      onAnnounce(language === 'hi' ? 'ग्राफ की सीमा पर पहुँच गए।' : 'Reached end of curve.');
      return;
    }
    onFocusPoint(next);
    speakPoint(next);
  };

  const jumpLandmark = (dir: 1 | -1) => {
    if (landmarkIndices.length === 0) return;
    const candidate =
      dir === 1
        ? landmarkIndices.find((i) => i > safeIdx) ?? landmarkIndices[0]
        : [...landmarkIndices].reverse().find((i) => i < safeIdx) ?? landmarkIndices[landmarkIndices.length - 1];
    onFocusPoint(candidate);
    speakPoint(candidate);
  };

  const handleSweep = async () => {
    if (sweeping) {
      spatialAudio.stopSweep();
      setSweeping(false);
      return;
    }
    setSweeping(true);
    onAnnounce(plot.trend_summary[language]);
    await spatialAudio.playPlotSweep(plot, (idx) => onFocusPoint(idx));
    setSweeping(false);
    speechEngine.speak(plot.trend_summary[language], language, 0.5);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepPoint(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPoint(-1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        jumpLandmark(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        jumpLandmark(-1);
      } else if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        handleSweep();
      } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        speakPoint(safeIdx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Map coordinates to SVG viewBox (pad=12, width=88, height=76)
  const mapX = (x: number) =>
    12 + ((x - plot.x_axis.min) / Math.max(1e-6, plot.x_axis.max - plot.x_axis.min)) * 82;
  const mapY = (y: number) =>
    84 - ((y - plot.y_axis.min) / Math.max(1e-6, plot.y_axis.max - plot.y_axis.min)) * 72;

  const polylinePoints = plot.points.map((p) => `${mapX(p.x)},${mapY(p.y)}`).join(' ');
  const zeroY = plot.y_axis.min <= 0 && plot.y_axis.max >= 0 ? mapY(0) : null;
  const zeroX = plot.x_axis.min <= 0 && plot.x_axis.max >= 0 ? mapX(0) : null;
  const currentFreq = Math.round(spatialAudio.yToFreq(activePoint.y, plot.y_axis.min, plot.y_axis.max));

  return (
    <section
      aria-label={plot.title[language]}
      className="hc-card rounded-2xl border border-slate-700 bg-slate-900/80 p-5 shadow-xl"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-violet-500/20 px-2.5 py-0.5 text-xs font-semibold text-violet-300 border border-violet-500/40">
              Pitch-Sonified 2D Plot
            </span>
            <span className="text-xs text-slate-400">{plot.figure_ref}</span>
            {plot.equation_hint && (
              <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs text-amber-300">
                {plot.equation_hint}
              </span>
            )}
          </div>
          <h2 className="mt-2 text-xl font-bold text-white">{plot.title[language]}</h2>
          <p className="mt-1 text-sm text-slate-300">{plot.trend_summary[language]}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => speakPoint(safeIdx)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 border border-slate-600"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Hear Point (R)
          </button>
          <button
            type="button"
            onClick={handleSweep}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-300"
          >
            {sweeping ? <Square className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            {sweeping ? 'Stop Sweep' : 'Sonify Full Curve (P)'}
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 rounded-xl border border-slate-700 bg-slate-950 p-3">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-medium text-violet-300">
              <Activity className="h-4 w-4" aria-hidden="true" />
              Audio Pitch: {currentFreq} Hz (220 Hz low → 880 Hz high)
            </span>
            <span>← / → step curve • ↑ / ↓ jump landmarks</span>
          </div>

          <div className="relative h-80 w-full overflow-hidden rounded-lg bg-slate-950 border border-slate-800">
            {curtainMode ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center bg-black">
                <EyeOff className="h-12 w-12 text-amber-400 mb-3" aria-hidden="true" />
                <p className="text-lg font-bold text-amber-300">Blindfold Curtain Active (Ctrl + B)</p>
                <p className="mt-2 max-w-md text-sm text-slate-300">
                  Press P to hear the entire curve rise and fall in stereo pitch. Double chimes mark roots (y = 0); harmonic bells mark vertices!
                </p>
                <p className="mt-4 rounded-lg border border-violet-500/40 bg-violet-500/10 px-4 py-2 font-mono text-sm text-violet-200">
                  ({activePoint.x}, {activePoint.y}) • {currentFreq} Hz
                </p>
              </div>
            ) : (
              <svg viewBox="0 0 100 100" className="h-full w-full" role="img" aria-label={plot.title[language]}>
                {/* Axes */}
                <line x1="12" y1="84" x2="94" y2="84" stroke="#475569" strokeWidth="0.6" />
                <line x1="12" y1="12" x2="12" y2="84" stroke="#475569" strokeWidth="0.6" />
                {zeroY !== null && (
                  <line x1="12" y1={zeroY} x2="94" y2={zeroY} stroke="#64748b" strokeDasharray="2 1.5" strokeWidth="0.5" />
                )}
                {zeroX !== null && (
                  <line x1={zeroX} y1="12" x2={zeroX} y2="84" stroke="#64748b" strokeDasharray="2 1.5" strokeWidth="0.5" />
                )}

                {/* Curve */}
                <polyline
                  fill="none"
                  stroke="#a78bfa"
                  strokeWidth="1.4"
                  points={polylinePoints}
                />

                {/* Points */}
                {plot.points.map((pt, idx) => {
                  const isActive = idx === safeIdx;
                  const isLandmark = Boolean(pt.landmark);
                  return (
                    <g
                      key={idx}
                      onClick={() => {
                        onFocusPoint(idx);
                        speakPoint(idx);
                      }}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={mapX(pt.x)}
                        cy={mapY(pt.y)}
                        r={isActive ? '3.4' : isLandmark ? '2.4' : '1.5'}
                        fill={isActive ? '#fbbf24' : isLandmark ? '#34d399' : '#c4b5fd'}
                        stroke="#020617"
                        strokeWidth="0.5"
                      />
                    </g>
                  );
                })}

                <text x="53" y="95" textAnchor="middle" fontSize="3.4" fill="#94a3b8">
                  {plot.x_axis.label[language]} {plot.x_axis.unit ? `(${plot.x_axis.unit})` : ''}
                </text>
                <text x="5" y="48" textAnchor="middle" fontSize="3.2" fill="#94a3b8" transform="rotate(-90 5 48)">
                  {plot.y_axis.label[language]} {plot.y_axis.unit ? `(${plot.y_axis.unit})` : ''}
                </text>
              </svg>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-xl border border-slate-700 bg-slate-950/90 p-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wide text-violet-300">
              Point {safeIdx + 1} of {plot.points.length}
            </span>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-900 border border-slate-700 p-3">
                <p className="text-xs text-slate-400">{plot.x_axis.label[language]}</p>
                <p className="text-xl font-bold text-white">
                  {activePoint.x} <span className="text-xs text-slate-400">{plot.x_axis.unit}</span>
                </p>
              </div>
              <div className="rounded-xl bg-slate-900 border border-slate-700 p-3">
                <p className="text-xs text-slate-400">{plot.y_axis.label[language]}</p>
                <p className="text-xl font-bold text-amber-300">
                  {activePoint.y} <span className="text-xs text-slate-400">{plot.y_axis.unit}</span>
                </p>
              </div>
            </div>

            {activePoint.landmark && (
              <div className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-950/40 p-3 text-sm text-emerald-100">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase text-emerald-300">
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  Key Mathematical Landmark
                </p>
                <p className="mt-1">{activePoint.landmark[language]}</p>
              </div>
            )}

            <div className="mt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-2">
                Jump to Landmarks (↑ / ↓)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {landmarkIndices.map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      onFocusPoint(idx);
                      speakPoint(idx);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium border ${
                      idx === safeIdx
                        ? 'bg-amber-400 text-slate-950 border-amber-300 font-bold'
                        : 'bg-slate-900 text-slate-200 border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    ({plot.points[idx].x}, {plot.points[idx].y})
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={() => stepPoint(-1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Step Left (←)
            </button>
            <button
              type="button"
              onClick={() => stepPoint(1)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-400 px-3.5 py-2 text-sm font-bold text-slate-950 hover:bg-violet-300"
            >
              Step Right (→)
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
