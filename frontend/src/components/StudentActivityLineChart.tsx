import React, { useState, useRef } from 'react';

export interface StudentChartLine {
  id: string;
  fullName: string;
  username: string;
  color: string;
  values: number[];
}

export interface StudentActivityLineChartProps {
  sampleTimesMs: number[];
  lines: StudentChartLine[];
  highlightedStudentId: string | null;
  onHighlightStudent: (studentId: string | null) => void;
}

const MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function formatAxisTimestamp(ms: number, spanMs: number, multiYear: boolean): string {
  const d = new Date(ms);
  const pad = (n: number) => n.toString().padStart(2, '0');
  const day = d.getDate();
  const mon = MONTHS_SHORT[d.getMonth()];
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;

  if (spanMs <= 36 * 3600 * 1000) {
    return `${day} ${mon} ${time}`;
  }
  if (multiYear) {
    return `${day} ${mon} '${d.getFullYear().toString().slice(-2)}`;
  }
  return `${day} ${mon}`;
}

function formatTooltipTimestamp(ms: number, spanMs: number): string {
  const d = new Date(ms);
  const pad = (n: number) => n.toString().padStart(2, '0');
  const day = pad(d.getDate());
  const mon = pad(d.getMonth() + 1);
  const yr = d.getFullYear();
  if (spanMs <= 14 * 24 * 3600 * 1000) {
    return `${day}/${mon}/${yr} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  return `${day}/${mon}/${yr}`;
}

export const StudentActivityLineChart: React.FC<StudentActivityLineChartProps> = ({
  sampleTimesMs,
  lines,
  highlightedStudentId,
  onHighlightStudent,
}) => {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [hoverXRatio, setHoverXRatio] = useState<number>(0.5);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const K = sampleTimesMs.length;
  if (K < 2) {
    return null;
  }

  const startMs = sampleTimesMs[0];
  const endMs = sampleTimesMs[K - 1];
  const spanMs = Math.max(60_000, endMs - startMs);
  const multiYear = new Date(startMs).getFullYear() !== new Date(endMs).getFullYear();

  let maxVal = 0;
  for (const line of lines) {
    for (const v of line.values) {
      if (v > maxVal) maxVal = v;
    }
  }

  const yStep = Math.max(1, Math.ceil(maxVal / 4));
  const yMax = yStep * 4;
  const yTicks = [0, yStep, yStep * 2, yStep * 3, yMax];

  const W = 960;
  const H = 310;
  const padLeft = 40;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 30;
  const chartW = W - padLeft - padRight;
  const chartH = H - padTop - padBottom;

  const getX = (idx: number) => {
    const t = sampleTimesMs[idx];
    return padLeft + ((t - startMs) / spanMs) * chartW;
  };
  const getY = (val: number) => padTop + chartH - (val / yMax) * chartH;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const svgX = ((e.clientX - rect.left) / rect.width) * W;
    const svgY = ((e.clientY - rect.top) / rect.height) * H;

    const clampedRatio = Math.max(0, Math.min(1, (svgX - padLeft) / chartW));
    const targetTime = startMs + clampedRatio * spanMs;

    // Búsqueda del punto temporal más cercano
    let bestIdx = 0;
    let bestTimeDiff = Math.abs(sampleTimesMs[0] - targetTime);
    for (let i = 1; i < K; i++) {
      const diff = Math.abs(sampleTimesMs[i] - targetTime);
      if (diff < bestTimeDiff) {
        bestTimeDiff = diff;
        bestIdx = i;
      }
    }

    setHoverIndex(bestIdx);
    setHoverXRatio(clampedRatio);

    // Detectar línea más cercana al puntero verticalmente para resaltarla
    if (lines.length > 0) {
      let closestId: string | null = null;
      let minVertDist = 18;
      for (const line of lines) {
        const val = line.values[bestIdx] ?? 0;
        const dist = Math.abs(getY(val) - svgY);
        if (dist < minVertDist) {
          minVertDist = dist;
          closestId = line.id;
        }
      }
      onHighlightStudent(closestId);
    }
  };

  const handleMouseLeave = () => {
    setHoverIndex(null);
    onHighlightStudent(null);
  };

  // Índices de etiquetas en eje X (hasta 5 marcas)
  const xTickIndices: number[] = [0];
  if (K >= 5) {
    xTickIndices.push(Math.round((K - 1) * 0.25));
    xTickIndices.push(Math.round((K - 1) * 0.5));
    xTickIndices.push(Math.round((K - 1) * 0.75));
  } else if (K >= 3) {
    xTickIndices.push(Math.floor((K - 1) / 2));
  }
  xTickIndices.push(K - 1);

  // Orden de pintado: la línea resaltada siempre al final (encima de todas)
  const orderedLines = highlightedStudentId
    ? [
        ...lines.filter((l) => l.id !== highlightedStudentId),
        ...lines.filter((l) => l.id === highlightedStudentId),
      ]
    : lines;

  // Datos del tooltip en el instante bajo el cursor
  const tooltipItems =
    hoverIndex !== null
      ? [...lines]
          .map((l) => ({
            id: l.id,
            fullName: l.fullName,
            color: l.color,
            value: l.values[hoverIndex] ?? 0,
            isHighlighted: l.id === highlightedStudentId,
          }))
          .sort((a, b) => {
            if (a.isHighlighted !== b.isHighlighted) return a.isHighlighted ? -1 : 1;
            if (b.value !== a.value) return b.value - a.value;
            return a.fullName.localeCompare(b.fullName, 'es', { sensitivity: 'base' });
          })
      : [];

  const MAX_TOOLTIP_ROWS = 12;
  const visibleTooltipItems = tooltipItems.slice(0, MAX_TOOLTIP_ROWS);
  const hiddenTooltipCount = Math.max(0, tooltipItems.length - MAX_TOOLTIP_ROWS);

  return (
    <div style={{ position: 'relative', width: '100%', userSelect: 'none' }}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        style={{
          width: '100%',
          height: 'auto',
          display: 'block',
          overflow: 'visible',
          cursor: 'crosshair',
        }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        role="img"
        aria-label="Gráfica acumulada de actividad por alumno"
      >
        {/* Rejilla horizontal y eje Y */}
        {yTicks.map((tick) => {
          const y = getY(tick);
          const isZero = tick === 0;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={W - padRight}
                y2={y}
                stroke={isZero ? '#cbd5e1' : '#f1f5f9'}
                strokeWidth={isZero ? '1.25' : '1'}
                strokeDasharray={isZero ? undefined : '4 4'}
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize="11"
                fill="#64748b"
                fontWeight={isZero ? 600 : 500}
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Estado sin líneas seleccionadas */}
        {lines.length === 0 && (
          <text
            x={padLeft + chartW / 2}
            y={padTop + chartH / 2}
            textAnchor="middle"
            fontSize="13"
            fill="#94a3b8"
          >
            Ningún alumno seleccionado
          </text>
        )}

        {/* Series por alumno */}
        {orderedLines.map((line) => {
          const isHighlighted = highlightedStudentId === line.id;
          const isDimmed = highlightedStudentId !== null && !isHighlighted;

          const dPath = line.values
            .map((val, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(val).toFixed(1)}`)
            .join(' ');

          return (
            <g
              key={line.id}
              style={{
                opacity: isDimmed ? 0.16 : 1,
                transition: 'opacity 0.12s ease',
              }}
            >
              {isHighlighted && (
                <path
                  d={dPath}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              <path
                d={dPath}
                fill="none"
                stroke={line.color}
                strokeWidth={isHighlighted ? '3' : '1.85'}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          );
        })}

        {/* Línea guía vertical y puntos en hover */}
        {hoverIndex !== null && lines.length > 0 && (
          <g>
            <line
              x1={getX(hoverIndex)}
              y1={padTop}
              x2={getX(hoverIndex)}
              y2={getY(0)}
              stroke="#64748b"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            {orderedLines.map((line) => {
              const isHighlighted = highlightedStudentId === line.id;
              const isDimmed = highlightedStudentId !== null && !isHighlighted;
              if (isDimmed) return null;
              const val = line.values[hoverIndex] ?? 0;
              return (
                <circle
                  key={line.id}
                  cx={getX(hoverIndex)}
                  cy={getY(val)}
                  r={isHighlighted ? '4.5' : '3'}
                  fill={line.color}
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              );
            })}
          </g>
        )}

        {/* Etiquetas Eje X */}
        {xTickIndices.map((idx, pos) => {
          const anchor =
            pos === 0 ? 'start' : pos === xTickIndices.length - 1 ? 'end' : 'middle';
          return (
            <text
              key={`${idx}-${pos}`}
              x={getX(idx)}
              y={H - 8}
              fontSize="10.5"
              fill="#64748b"
              textAnchor={anchor}
            >
              {formatAxisTimestamp(sampleTimesMs[idx], spanMs, multiYear)}
            </text>
          );
        })}
      </svg>

      {/* Tooltip flotante */}
      {hoverIndex !== null && visibleTooltipItems.length > 0 && (
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: hoverXRatio > 0.55 ? undefined : `calc(${(hoverXRatio * 100).toFixed(1)}% + 24px)`,
            right: hoverXRatio > 0.55 ? `calc(${((1 - hoverXRatio) * 100).toFixed(1)}% + 24px)` : undefined,
            backgroundColor: 'rgba(15, 23, 42, 0.94)',
            color: '#f8fafc',
            borderRadius: '0.5rem',
            padding: '0.5rem 0.65rem',
            fontSize: '0.75rem',
            boxShadow: '0 10px 15px -3px rgba(0,0,0,0.2)',
            pointerEvents: 'none',
            zIndex: 20,
            minWidth: 180,
            maxWidth: 260,
          }}
        >
          <div
            style={{
              fontWeight: 600,
              color: '#cbd5e1',
              borderBottom: '1px solid rgba(148, 163, 184, 0.25)',
              paddingBottom: '0.3rem',
              marginBottom: '0.35rem',
              fontSize: '0.7rem',
            }}
          >
            {formatTooltipTimestamp(sampleTimesMs[hoverIndex], spanMs)}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
            {visibleTooltipItems.map((item) => (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.65rem',
                  fontWeight: item.isHighlighted ? 700 : 400,
                  color: item.isHighlighted ? '#ffffff' : '#e2e8f0',
                }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: item.color,
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {item.fullName}
                  </span>
                </span>
                <strong style={{ fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                  {item.value}
                </strong>
              </div>
            ))}
            {hiddenTooltipCount > 0 && (
              <div style={{ color: '#94a3b8', fontSize: '0.6875rem', marginTop: '0.15rem' }}>
                +{hiddenTooltipCount} más
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
