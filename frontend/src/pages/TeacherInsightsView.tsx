import React, { useEffect, useState, useMemo, useCallback, useId } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import {
  TeachingSpace,
  TeacherSpaceActivityInsightsDTO,
  SpaceActivityEvent,
} from '../types';
import { StudentActivityLineChart, StudentChartLine } from '../components/StudentActivityLineChart';
import {
  RotateCw,
  Search,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  ExternalLink,
} from 'lucide-react';

type EventFilter = 'SUBMISSION' | 'PREVIEW' | 'BOTH';
type CountMode = 'UNIQUE_EXERCISES' | 'TOTAL_EVENTS';
type ResultFilter = 'ALL' | 'PASSED' | 'PARTIAL' | 'FAILED';
type TimePreset = '2h' | '24h' | '7d' | '30d' | '90d' | 'all' | 'custom';
type StudentSortKey =
  | 'name'
  | 'chartValue'
  | 'uniquePreviews'
  | 'totalPreviews'
  | 'uniqueSubmissions'
  | 'solvedExercises'
  | 'totalSubmissions'
  | 'lastActivity';

const STUDENT_LINE_PALETTE = [
  '#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2',
  '#db2777', '#ca8a04', '#4f46e5', '#059669', '#e11d48', '#7c3aed',
  '#d97706', '#0284c7', '#c026d3', '#65a30d', '#0d9488', '#b91c1c',
  '#1d4ed8', '#15803d', '#9f1239', '#6d28d9', '#b45309', '#0369a1',
];

const nameCollator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

function toDateTimeLocalString(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function buildSampleTimes(startMs: number, endMs: number): number[] {
  const safeEnd = Math.max(startMs + 60_000, endMs);
  const spanMs = safeEnd - startMs;
  const minutes = spanMs / 60_000;
  const hours = minutes / 60;
  const days = hours / 24;

  let stepMs: number;
  if (minutes <= 30) stepMs = 60_000;
  else if (hours <= 2) stepMs = 2 * 60_000;
  else if (hours <= 6) stepMs = 5 * 60_000;
  else if (hours <= 12) stepMs = 15 * 60_000;
  else if (hours <= 48) stepMs = 60 * 60_000;
  else if (days <= 14) stepMs = 6 * 3600_000;
  else if (days <= 120) stepMs = 24 * 3600_000;
  else if (days <= 365) stepMs = 3 * 24 * 3600_000;
  else stepMs = 7 * 24 * 3600_000;

  const pts: number[] = [startMs];
  let cur = startMs + stepMs;
  while (cur < safeEnd) {
    pts.push(cur);
    cur += stepMs;
  }
  if (pts[pts.length - 1] !== safeEnd) {
    pts.push(safeEnd);
  }
  return pts;
}

function matchesEventFilter(
  ev: SpaceActivityEvent,
  eventFilter: EventFilter,
  resultFilter: ResultFilter
): boolean {
  if (eventFilter !== 'BOTH' && ev.type !== eventFilter) {
    return false;
  }
  if (resultFilter !== 'ALL' && ev.status !== resultFilter) {
    return false;
  }
  return true;
}

function formatCompactDateTime(ms: number | null): string {
  if (!ms) return '—';
  const d = new Date(ms);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear().toString().slice(-2)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const visuallyHiddenStyle: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: 'hidden',
  clipPath: 'inset(50%)',
  whiteSpace: 'nowrap',
  border: 0,
};

const segmentedGroupStyle: React.CSSProperties = {
  display: 'inline-flex',
  backgroundColor: '#f1f5f9',
  padding: '2px',
  borderRadius: '0.425rem',
  gap: '2px',
};

function getSegmentedButtonStyle(active: boolean): React.CSSProperties {
  return {
    padding: '0.28rem 0.6rem',
    fontSize: '0.75rem',
    fontWeight: active ? 600 : 500,
    color: active ? '#0f172a' : '#64748b',
    backgroundColor: active ? '#ffffff' : 'transparent',
    border: 'none',
    borderRadius: '0.325rem',
    cursor: 'pointer',
    boxShadow: active ? '0 1px 2px rgba(15, 23, 42, 0.08)' : 'none',
    transition: 'all 0.12s ease',
    whiteSpace: 'nowrap',
    minHeight: 28,
  };
}

export const TeacherInsightsView: React.FC = () => {
  const tableCaptionId = useId();

  // Espacios y datos
  const [spaces, setSpaces] = useState<TeachingSpace[]>([]);
  const [selectedSpaceId, setSelectedSpaceId] = useState<string>('');
  const [insights, setInsights] = useState<TeacherSpaceActivityInsightsDTO | null>(null);
  const [loadingSpaces, setLoadingSpaces] = useState<boolean>(true);
  const [loadingInsights, setLoadingInsights] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Configuración de métrica en gráfica
  const [eventFilter, setEventFilter] = useState<EventFilter>('BOTH');
  const [countMode, setCountMode] = useState<CountMode>('TOTAL_EVENTS');
  const [resultFilter, setResultFilter] = useState<ResultFilter>('ALL');

  // Configuración de línea temporal
  const [timePreset, setTimePreset] = useState<TimePreset>('all');
  const [fromStr, setFromStr] = useState<string>(() =>
    toDateTimeLocalString(Date.now() - 30 * 24 * 3600_000)
  );
  const [toStr, setToStr] = useState<string>(() => toDateTimeLocalString(Date.now()));

  // Selección, resaltado y filtrado de alumnos
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [highlightedStudentId, setHighlightedStudentId] = useState<string | null>(null);
  const [studentSearch, setStudentSearch] = useState<string>('');

  // Ordenación de tabla de alumnos
  const [sortKey, setSortKey] = useState<StudentSortKey>('chartValue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [sortAnnouncement, setSortAnnouncement] = useState<string>('');

  // Cargar lista de espacios docentes al montar
  useEffect(() => {
    setLoadingSpaces(true);
    api
      .listSpaces()
      .then((spList) => {
        setSpaces(spList);
        if (spList.length > 0) {
          setSelectedSpaceId(spList[0].id);
        }
      })
      .catch((err) => setError(err.message || 'Error al cargar espacios docentes'))
      .finally(() => setLoadingSpaces(false));
  }, []);

  // Calcular inicio histórico para preset 'all'
  const computeAllStartMs = useCallback((data: TeacherSpaceActivityInsightsDTO | null): number => {
    const now = Date.now();
    if (!data) return now - 30 * 24 * 3600_000;

    let earliestEventMs = Infinity;
    for (const st of data.students) {
      if (st.events.length > 0 && st.events[0].timestampMs < earliestEventMs) {
        earliestEventMs = st.events[0].timestampMs;
      }
    }

    if (Number.isFinite(earliestEventMs)) {
      return earliestEventMs - 3600_000;
    }
    const spaceCreatedMs = data.spaceCreatedAt ? new Date(data.spaceCreatedAt).getTime() : NaN;
    if (Number.isFinite(spaceCreatedMs)) {
      return spaceCreatedMs;
    }
    return now - 30 * 24 * 3600_000;
  }, []);

  const applyPresetDates = useCallback(
    (preset: Exclude<TimePreset, 'custom'>, dataRef: TeacherSpaceActivityInsightsDTO | null) => {
      const now = Date.now();
      let start = now - 30 * 24 * 3600_000;
      if (preset === '2h') start = now - 2 * 3600_000;
      else if (preset === '24h') start = now - 24 * 3600_000;
      else if (preset === '7d') start = now - 7 * 24 * 3600_000;
      else if (preset === '30d') start = now - 30 * 24 * 3600_000;
      else if (preset === '90d') start = now - 90 * 24 * 3600_000;
      else if (preset === 'all') start = computeAllStartMs(dataRef);

      setFromStr(toDateTimeLocalString(start));
      setToStr(toDateTimeLocalString(now));
    },
    [computeAllStartMs]
  );

  // Cargar datos del espacio seleccionado
  const loadSpaceInsights = useCallback(
    async (spaceId: string, resetSelection: boolean) => {
      if (!spaceId) return;
      setLoadingInsights(true);
      setError(null);
      try {
        const res = await api.getTeacherSpaceActivityInsights(spaceId);
        setInsights(res);
        if (resetSelection) {
          setSelectedStudentIds(new Set(res.students.map((s) => s.id)));
        }
        if (timePreset !== 'custom') {
          applyPresetDates(timePreset, res);
        }
      } catch (err: any) {
        setError(err.message || 'Error al cargar actividad del espacio');
      } finally {
        setLoadingInsights(false);
      }
    },
    [timePreset, applyPresetDates]
  );

  useEffect(() => {
    if (!selectedSpaceId) return;
    loadSpaceInsights(selectedSpaceId, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSpaceId]);

  const handlePresetClick = (preset: Exclude<TimePreset, 'custom'>) => {
    setTimePreset(preset);
    applyPresetDates(preset, insights);
  };

  // Ventana temporal activa [startMs, endMs]
  const { startMs, endMs } = useMemo(() => {
    const parsedFrom = new Date(fromStr).getTime();
    const parsedTo = new Date(toStr).getTime();
    const fallbackEnd = Date.now();
    const fallbackStart = fallbackEnd - 30 * 24 * 3600_000;

    const s = Number.isFinite(parsedFrom) ? parsedFrom : fallbackStart;
    const e = Number.isFinite(parsedTo) ? parsedTo : fallbackEnd;
    return s <= e ? { startMs: s, endMs: Math.max(s + 60_000, e) } : { startMs: e, endMs: s };
  }, [fromStr, toStr]);

  const sampleTimesMs = useMemo(() => buildSampleTimes(startMs, endMs), [startMs, endMs]);

  // Asignar color estable a cada alumno del espacio
  const colorByStudentId = useMemo(() => {
    const map = new Map<string, string>();
    if (!insights) return map;
    insights.students.forEach((st, idx) => {
      map.set(st.id, STUDENT_LINE_PALETTE[idx % STUDENT_LINE_PALETTE.length]);
    });
    return map;
  }, [insights]);

  // Calcular curva acumulada y métricas del rango [startMs, endMs] para cada alumno
  const computedStudents = useMemo(() => {
    if (!insights) return [];
    const K = sampleTimesMs.length;

    return insights.students.map((st) => {
      const color = colorByStudentId.get(st.id) || '#2563eb';
      const values = new Array<number>(K).fill(0);

      // Barrido lineal para curva acumulada de la métrica activa
      const events = st.events;
      const n = events.length;
      let idx = 0;
      while (idx < n && events[idx].timestampMs < startMs) {
        idx++;
      }

      const firstInWindowIdx = idx;
      let runningCount = 0;
      const seenChartExercises = new Set<string>();

      for (let k = 0; k < K; k++) {
        const limitMs = sampleTimesMs[k];
        while (idx < n && events[idx].timestampMs <= limitMs) {
          const ev = events[idx];
          if (ev.timestampMs <= endMs && matchesEventFilter(ev, eventFilter, resultFilter)) {
            runningCount++;
            seenChartExercises.add(ev.exerciseKey);
          }
          idx++;
        }
        values[k] = countMode === 'UNIQUE_EXERCISES' ? seenChartExercises.size : runningCount;
      }

      // Resumen completo del alumno en [startMs, endMs] para la tabla
      const uniquePreviewEx = new Set<string>();
      const uniqueSubEx = new Set<string>();
      const solvedEx = new Set<string>();
      let totalPreviews = 0;
      let totalSubmissions = 0;
      let lastActivityMs: number | null = null;

      for (let i = firstInWindowIdx; i < n; i++) {
        const ev = events[i];
        if (ev.timestampMs > endMs) break;
        lastActivityMs = ev.timestampMs;
        if (ev.type === 'PREVIEW') {
          totalPreviews++;
          uniquePreviewEx.add(ev.exerciseKey);
        } else {
          totalSubmissions++;
          uniqueSubEx.add(ev.exerciseKey);
          if (ev.status === 'PASSED') {
            solvedEx.add(ev.exerciseKey);
          }
        }
      }

      const chartValue = values[K - 1] ?? 0;

      return {
        id: st.id,
        fullName: st.fullName,
        username: st.username,
        tags: st.tags,
        color,
        values,
        chartValue,
        uniquePreviews: uniquePreviewEx.size,
        totalPreviews,
        uniqueSubmissions: uniqueSubEx.size,
        solvedExercises: solvedEx.size,
        totalSubmissions,
        lastActivityMs,
      };
    });
  }, [insights, sampleTimesMs, startMs, endMs, eventFilter, resultFilter, countMode, colorByStudentId]);

  // Filtrado en tabla por texto
  const filteredTableStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return computedStudents;
    return computedStudents.filter((st) => st.fullName.toLowerCase().includes(q));
  }, [computedStudents, studentSearch]);

  // Ordenación de filas en tabla
  const sortedTableStudents = useMemo(() => {
    const factor = sortDir === 'asc' ? 1 : -1;
    return [...filteredTableStudents].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'name':
          cmp = nameCollator.compare(a.fullName, b.fullName);
          break;
        case 'chartValue':
          cmp = a.chartValue - b.chartValue;
          break;
        case 'uniquePreviews':
          cmp = a.uniquePreviews - b.uniquePreviews;
          break;
        case 'totalPreviews':
          cmp = a.totalPreviews - b.totalPreviews;
          break;
        case 'uniqueSubmissions':
          cmp = a.uniqueSubmissions - b.uniqueSubmissions;
          break;
        case 'solvedExercises':
          cmp = a.solvedExercises - b.solvedExercises;
          break;
        case 'totalSubmissions':
          cmp = a.totalSubmissions - b.totalSubmissions;
          break;
        case 'lastActivity':
          cmp = (a.lastActivityMs ?? 0) - (b.lastActivityMs ?? 0);
          break;
      }
      if (cmp !== 0) return factor * cmp;
      return nameCollator.compare(a.fullName, b.fullName);
    });
  }, [filteredTableStudents, sortKey, sortDir]);

  // Líneas visibles en la gráfica
  const visibleChartLines: StudentChartLine[] = useMemo(() => {
    return computedStudents
      .filter((st) => selectedStudentIds.has(st.id))
      .map((st) => ({
        id: st.id,
        fullName: st.fullName,
        username: st.username,
        color: st.color,
        values: st.values,
      }));
  }, [computedStudents, selectedStudentIds]);

  const handleSort = (key: StudentSortKey, label: string) => {
    const nextDir: 'asc' | 'desc' =
      sortKey === key ? (sortDir === 'asc' ? 'desc' : 'asc') : key === 'name' ? 'asc' : 'desc';
    setSortKey(key);
    setSortDir(nextDir);
    setSortAnnouncement(
      `Ordenado por ${label}, ${nextDir === 'asc' ? 'ascendente' : 'descendente'}`
    );
  };

  const toggleStudent = (id: string) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSoloStudent = (id: string) => {
    setSelectedStudentIds((prev) => {
      if (prev.size === 1 && prev.has(id)) {
        return new Set(filteredTableStudents.map((s) => s.id));
      }
      return new Set([id]);
    });
  };

  const selectAllFiltered = () => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      filteredTableStudents.forEach((s) => next.add(s.id));
      return next;
    });
  };

  const deselectAllFiltered = () => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      filteredTableStudents.forEach((s) => next.delete(s.id));
      return next;
    });
  };

  const invertFiltered = () => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      filteredTableStudents.forEach((s) => {
        if (next.has(s.id)) next.delete(s.id);
        else next.add(s.id);
      });
      return next;
    });
  };

  const selectActiveOnly = () => {
    setSelectedStudentIds(
      new Set(
        filteredTableStudents
          .filter((s) => s.totalPreviews > 0 || s.totalSubmissions > 0)
          .map((s) => s.id)
      )
    );
  };

  const renderSortHeader = (
    key: StudentSortKey,
    label: string,
    align: 'left' | 'right' = 'right'
  ) => {
    const isSorted = sortKey === key;
    return (
      <th
        scope="col"
        aria-sort={isSorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : undefined}
        style={{
          padding: 0,
          backgroundColor: '#f8fafc',
          borderBottom: '2px solid #e2e8f0',
          whiteSpace: 'nowrap',
        }}
      >
        <button
          type="button"
          onClick={() => handleSort(key, label)}
          style={{
            width: '100%',
            minHeight: 34,
            padding: '0.5rem 0.65rem',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: align === 'right' ? 'flex-end' : 'flex-start',
            gap: '0.3rem',
            fontSize: '0.75rem',
            fontWeight: 700,
            color: isSorted ? '#0f172a' : '#475569',
            textAlign: align,
          }}
        >
          <span>{label}</span>
          {isSorted ? (
            sortDir === 'asc' ? (
              <ArrowUp size={13} color="#2563eb" aria-hidden="true" style={{ flexShrink: 0 }} />
            ) : (
              <ArrowDown size={13} color="#2563eb" aria-hidden="true" style={{ flexShrink: 0 }} />
            )
          ) : (
            <ArrowUpDown
              size={12}
              color="#94a3b8"
              aria-hidden="true"
              style={{ flexShrink: 0, opacity: 0.65 }}
            />
          )}
        </button>
      </th>
    );
  };

  const activeMetricLabel = useMemo(() => {
    const evLabel =
      eventFilter === 'SUBMISSION' ? 'Envíos' : eventFilter === 'PREVIEW' ? 'Pruebas' : 'Ambos';
    const modeLabel = countMode === 'UNIQUE_EXERCISES' ? 'Ejercicios' : 'Total';
    return `${modeLabel} (${evLabel})`;
  }, [eventFilter, countMode]);

  if (loadingSpaces) {
    return (
      <div className="app-container">
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
          Cargando...
        </div>
      </div>
    );
  }

  if (spaces.length === 0) {
    return (
      <div className="app-container">
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
          No hay espacios docentes disponibles.
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      {/* Barra de configuración */}
      <div
        className="card"
        style={{
          padding: '0.875rem 1rem',
          marginBottom: '1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        {/* Fila 1: Espacio + Métrica */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.875rem',
            alignItems: 'flex-end',
          }}
        >
          {/* Espacio Docente */}
          <div style={{ minWidth: 220, flex: '1 1 220px', maxWidth: 320 }}>
            <label
              htmlFor="insights-space-select"
              style={{
                display: 'block',
                fontSize: '0.6875rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                marginBottom: '0.25rem',
              }}
            >
              Espacio Docente
            </label>
            <div style={{ display: 'flex', gap: '0.375rem' }}>
              <select
                id="insights-space-select"
                className="input-field"
                value={selectedSpaceId}
                onChange={(e) => setSelectedSpaceId(e.target.value)}
                style={{ height: 32, padding: '0.25rem 0.6rem', fontSize: '0.8125rem' }}
              >
                {spaces.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-table-action"
                onClick={() => loadSpaceInsights(selectedSpaceId, false)}
                disabled={loadingInsights}
                title="Actualizar"
                aria-label="Actualizar datos"
                style={{ height: 32, width: 32, flexShrink: 0 }}
              >
                <RotateCw size={14} className={loadingInsights ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>

          {/* Evento */}
          <div>
            <span
              style={{
                display: 'block',
                fontSize: '0.6875rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                marginBottom: '0.25rem',
              }}
            >
              Actividad
            </span>
            <div style={segmentedGroupStyle} role="group" aria-label="Actividad">
              <button
                type="button"
                onClick={() => setEventFilter('SUBMISSION')}
                style={getSegmentedButtonStyle(eventFilter === 'SUBMISSION')}
              >
                Envíos
              </button>
              <button
                type="button"
                onClick={() => setEventFilter('PREVIEW')}
                style={getSegmentedButtonStyle(eventFilter === 'PREVIEW')}
              >
                Pruebas
              </button>
              <button
                type="button"
                onClick={() => setEventFilter('BOTH')}
                style={getSegmentedButtonStyle(eventFilter === 'BOTH')}
              >
                Ambos
              </button>
            </div>
          </div>

          {/* Modo de conteo */}
          <div>
            <span
              style={{
                display: 'block',
                fontSize: '0.6875rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                marginBottom: '0.25rem',
              }}
            >
              Conteo
            </span>
            <div style={segmentedGroupStyle} role="group" aria-label="Conteo">
              <button
                type="button"
                onClick={() => setCountMode('UNIQUE_EXERCISES')}
                style={getSegmentedButtonStyle(countMode === 'UNIQUE_EXERCISES')}
              >
                Por ejercicio
              </button>
              <button
                type="button"
                onClick={() => setCountMode('TOTAL_EVENTS')}
                style={getSegmentedButtonStyle(countMode === 'TOTAL_EVENTS')}
              >
                Total
              </button>
            </div>
          </div>

          {/* Filtro de resultado */}
          <div>
            <span
              style={{
                display: 'block',
                fontSize: '0.6875rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                marginBottom: '0.25rem',
              }}
            >
              Resultado
            </span>
            <div style={segmentedGroupStyle} role="group" aria-label="Resultado">
              <button
                type="button"
                onClick={() => setResultFilter('ALL')}
                style={getSegmentedButtonStyle(resultFilter === 'ALL')}
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => setResultFilter('PASSED')}
                style={getSegmentedButtonStyle(resultFilter === 'PASSED')}
              >
                100%
              </button>
              <button
                type="button"
                onClick={() => setResultFilter('PARTIAL')}
                style={getSegmentedButtonStyle(resultFilter === 'PARTIAL')}
              >
                Parciales
              </button>
              <button
                type="button"
                onClick={() => setResultFilter('FAILED')}
                style={getSegmentedButtonStyle(resultFilter === 'FAILED')}
              >
                Fallidos
              </button>
            </div>
          </div>
        </div>

        {/* Fila 2: Línea temporal */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.75rem',
            alignItems: 'center',
            paddingTop: '0.625rem',
            borderTop: '1px solid #f1f5f9',
          }}
        >
          <div style={segmentedGroupStyle} role="group" aria-label="Periodo rápido">
            {(
              [
                ['2h', '2h'],
                ['24h', '24h'],
                ['7d', '7d'],
                ['30d', '30d'],
                ['90d', '90d'],
                ['all', 'Todo'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => handlePresetClick(key)}
                style={getSegmentedButtonStyle(timePreset === key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              flexWrap: 'wrap',
            }}
          >
            <label
              htmlFor="insights-from-input"
              style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}
            >
              Desde
            </label>
            <input
              id="insights-from-input"
              type="datetime-local"
              className="input-field"
              value={fromStr}
              onChange={(e) => {
                setFromStr(e.target.value);
                setTimePreset('custom');
              }}
              style={{ width: 'auto', height: 30, padding: '0.15rem 0.5rem', fontSize: '0.75rem' }}
            />
            <label
              htmlFor="insights-to-input"
              style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b' }}
            >
              Hasta
            </label>
            <input
              id="insights-to-input"
              type="datetime-local"
              className="input-field"
              value={toStr}
              onChange={(e) => {
                setToStr(e.target.value);
                setTimePreset('custom');
              }}
              style={{ width: 'auto', height: 30, padding: '0.15rem 0.5rem', fontSize: '0.75rem' }}
            />
          </div>
        </div>
      </div>

      {error ? (
        <div className="card" style={{ textAlign: 'center', padding: '2rem', color: '#dc2626' }}>
          {error}
        </div>
      ) : loadingInsights && !insights ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
          Cargando...
        </div>
      ) : (
        <>
          {/* Gráfica Multilínea Acumulada */}
          <div className="card" style={{ padding: '1rem 1.125rem 0.75rem', marginBottom: '1rem' }}>
            <StudentActivityLineChart
              sampleTimesMs={sampleTimesMs}
              lines={visibleChartLines}
              highlightedStudentId={highlightedStudentId}
              onHighlightStudent={setHighlightedStudentId}
            />
          </div>

          {/* Selector y Resumen por Alumno */}
          <div className="card" style={{ padding: '0.875rem 1rem' }}>
            {/* Barra de selección y filtro de alumnos */}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.625rem',
                marginBottom: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
                <div style={{ position: 'relative', minWidth: 210 }}>
                  <Search
                    size={14}
                    style={{
                      position: 'absolute',
                      left: 9,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: '#94a3b8',
                      pointerEvents: 'none',
                    }}
                  />
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Buscar alumno..."
                    aria-label="Buscar alumno"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    style={{
                      height: 30,
                      paddingLeft: '1.85rem',
                      paddingRight: '0.5rem',
                      fontSize: '0.8125rem',
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem', alignItems: 'center' }}>
                <span
                  className="badge badge-neutral"
                  style={{ fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums' }}
                >
                  {visibleChartLines.length} / {computedStudents.length}
                </span>
                <button
                  type="button"
                  className="btn-table-action"
                  onClick={selectAllFiltered}
                  style={{ fontSize: '0.75rem', padding: '0.28rem 0.55rem' }}
                >
                  Todos
                </button>
                <button
                  type="button"
                  className="btn-table-action"
                  onClick={selectActiveOnly}
                  style={{ fontSize: '0.75rem', padding: '0.28rem 0.55rem' }}
                >
                  Con actividad
                </button>
                <button
                  type="button"
                  className="btn-table-action"
                  onClick={deselectAllFiltered}
                  style={{ fontSize: '0.75rem', padding: '0.28rem 0.55rem' }}
                >
                  Ninguno
                </button>
                <button
                  type="button"
                  className="btn-table-action"
                  onClick={invertFiltered}
                  style={{ fontSize: '0.75rem', padding: '0.28rem 0.55rem' }}
                >
                  Invertir
                </button>
              </div>
            </div>

            <div role="status" style={visuallyHiddenStyle}>
              {sortAnnouncement}
            </div>

            <div
              tabIndex={0}
              role="region"
              aria-labelledby={tableCaptionId}
              style={{
                overflow: 'auto',
                maxInlineSize: '100%',
                maxBlockSize: '65vh',
                containerType: 'inline-size',
              }}
            >
              <table
                style={{
                  width: '100%',
                  minInlineSize: 760,
                  borderCollapse: 'separate',
                  borderSpacing: 0,
                  fontSize: '0.8125rem',
                }}
              >
                <caption id={tableCaptionId} style={visuallyHiddenStyle}>
                  Alumnos del espacio docente
                </caption>
                <thead style={{ position: 'sticky', insetBlockStart: 0, zIndex: 1 }}>
                  <tr>
                    <th
                      scope="col"
                      style={{
                        width: 44,
                        padding: '0.5rem 0.5rem',
                        backgroundColor: '#f8fafc',
                        borderBottom: '2px solid #e2e8f0',
                        textAlign: 'center',
                      }}
                    >
                      <span style={visuallyHiddenStyle}>Visible en gráfica</span>
                    </th>
                    {renderSortHeader('name', 'Alumno', 'left')}
                    {renderSortHeader('chartValue', activeMetricLabel, 'right')}
                    {renderSortHeader('uniquePreviews', 'Ej. probados', 'right')}
                    {renderSortHeader('totalPreviews', 'Pruebas', 'right')}
                    {renderSortHeader('uniqueSubmissions', 'Ej. enviados', 'right')}
                    {renderSortHeader('solvedExercises', 'Superados 100%', 'right')}
                    {renderSortHeader('totalSubmissions', 'Envíos', 'right')}
                    {renderSortHeader('lastActivity', 'Última act.', 'right')}
                    <th
                      scope="col"
                      style={{
                        padding: '0.5rem 0.65rem',
                        backgroundColor: '#f8fafc',
                        borderBottom: '2px solid #e2e8f0',
                        textAlign: 'right',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        color: '#475569',
                      }}
                    >
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedTableStudents.length === 0 ? (
                    <tr>
                      <td
                        colSpan={10}
                        style={{ padding: '1.75rem', textAlign: 'center', color: '#94a3b8' }}
                      >
                        Sin alumnos
                      </td>
                    </tr>
                  ) : (
                    sortedTableStudents.map((st) => {
                      const isSelected = selectedStudentIds.has(st.id);
                      const isHighlighted = highlightedStudentId === st.id;
                      const isSolo = selectedStudentIds.size === 1 && isSelected;

                      return (
                        <tr
                          key={st.id}
                          onMouseEnter={() => {
                            if (isSelected) setHighlightedStudentId(st.id);
                          }}
                          onMouseLeave={() => setHighlightedStudentId(null)}
                          style={{
                            backgroundColor: isHighlighted
                              ? '#eff6ff'
                              : isSelected
                              ? '#ffffff'
                              : '#f8fafc',
                            opacity: isSelected ? 1 : 0.6,
                            transition: 'background-color 0.1s ease',
                          }}
                        >
                          <td
                            style={{
                              padding: '0.45rem 0.5rem',
                              borderBottom: '1px solid #f1f5f9',
                              textAlign: 'center',
                            }}
                          >
                            <label
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleStudent(st.id)}
                                aria-label={`Mostrar a ${st.fullName} en la gráfica`}
                                style={{ cursor: 'pointer' }}
                              />
                              <span
                                style={{
                                  width: 9,
                                  height: 9,
                                  borderRadius: '50%',
                                  backgroundColor: isSelected ? st.color : '#cbd5e1',
                                  display: 'inline-block',
                                  flexShrink: 0,
                                }}
                              />
                            </label>
                          </td>

                          <th
                            scope="row"
                            style={{
                              padding: '0.45rem 0.65rem',
                              borderBottom: '1px solid #f1f5f9',
                              textAlign: 'left',
                              fontWeight: 600,
                              color: '#0f172a',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {st.fullName}
                          </th>

                          <td
                            style={{
                              padding: '0.45rem 0.65rem',
                              borderBottom: '1px solid #f1f5f9',
                              textAlign: 'right',
                              fontWeight: 700,
                              color: '#1e3a8a',
                              backgroundColor: isHighlighted ? '#dbeafe' : '#f8fafc',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {st.chartValue}
                          </td>

                          <td
                            style={{
                              padding: '0.45rem 0.65rem',
                              borderBottom: '1px solid #f1f5f9',
                              textAlign: 'right',
                              color: '#334155',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {st.uniquePreviews}
                          </td>

                          <td
                            style={{
                              padding: '0.45rem 0.65rem',
                              borderBottom: '1px solid #f1f5f9',
                              textAlign: 'right',
                              color: '#64748b',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {st.totalPreviews}
                          </td>

                          <td
                            style={{
                              padding: '0.45rem 0.65rem',
                              borderBottom: '1px solid #f1f5f9',
                              textAlign: 'right',
                              color: '#334155',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {st.uniqueSubmissions}
                          </td>

                          <td
                            style={{
                              padding: '0.45rem 0.65rem',
                              borderBottom: '1px solid #f1f5f9',
                              textAlign: 'right',
                              fontWeight: st.solvedExercises > 0 ? 700 : 400,
                              color: st.solvedExercises > 0 ? '#15803d' : '#94a3b8',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {st.solvedExercises}
                          </td>

                          <td
                            style={{
                              padding: '0.45rem 0.65rem',
                              borderBottom: '1px solid #f1f5f9',
                              textAlign: 'right',
                              color: '#64748b',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {st.totalSubmissions}
                          </td>

                          <td
                            style={{
                              padding: '0.45rem 0.65rem',
                              borderBottom: '1px solid #f1f5f9',
                              textAlign: 'right',
                              color: '#64748b',
                              fontSize: '0.75rem',
                              whiteSpace: 'nowrap',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {formatCompactDateTime(st.lastActivityMs)}
                          </td>

                          <td
                            style={{
                              padding: '0.45rem 0.65rem',
                              borderBottom: '1px solid #f1f5f9',
                              textAlign: 'right',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                              }}
                            >
                              <button
                                type="button"
                                className="btn-table-action"
                                onClick={() => handleSoloStudent(st.id)}
                                style={{
                                  fontSize: '0.7rem',
                                  padding: '0.2rem 0.45rem',
                                  backgroundColor: isSolo ? '#eff6ff' : '#ffffff',
                                  borderColor: isSolo ? '#3b82f6' : '#cbd5e1',
                                  color: isSolo ? '#1d4ed8' : '#475569',
                                  fontWeight: isSolo ? 600 : 500,
                                }}
                                title={isSolo ? 'Mostrar todos de nuevo' : 'Mostrar solo este alumno'}
                              >
                                Solo
                              </button>
                              <Link
                                to={`/teacher/submissions?spaceId=${encodeURIComponent(
                                  selectedSpaceId
                                )}&studentId=${encodeURIComponent(
                                  st.id
                                )}&search=${encodeURIComponent(st.fullName)}`}
                                className="btn-table-action"
                                style={{
                                  padding: '0.22rem 0.4rem',
                                  textDecoration: 'none',
                                }}
                                title="Ver envíos del alumno"
                                aria-label={`Ver envíos de ${st.fullName}`}
                              >
                                <ExternalLink size={13} />
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
