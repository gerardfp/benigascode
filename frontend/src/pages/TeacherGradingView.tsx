import React, { useEffect, useState, useMemo, useCallback, useRef, useId } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import {
  TeachingSpace,
  TeacherCollectionDetail,
  CollectionGradingMatrix,
  GradingCell,
  StudentExerciseTimeline,
  TimelineEvent,
} from '../types';
import {
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Download,
  Scale,
  Zap,
  X,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Copy,
  Check,
  Search,
} from 'lucide-react';

const studentCollator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

function formatGrade(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatFullDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function getGradeColorStyle(grade: number, hasSubmissionOrManual: boolean): { bg: string; color: string; border: string } {
  if (!hasSubmissionOrManual && grade === 0) {
    return { bg: '#f1f5f9', color: '#64748b', border: '#cbd5e1' };
  }
  if (grade >= 9) {
    return { bg: '#dcfce7', color: '#166534', border: '#86efac' };
  }
  if (grade >= 5) {
    return { bg: '#ecfccb', color: '#3f6212', border: '#bef264' };
  }
  if (grade > 0) {
    return { bg: '#fef3c7', color: '#92400e', border: '#fde68a' };
  }
  return { bg: '#fee2e2', color: '#991b1b', border: '#fecaca' };
}

function isSubmissionInProgress(submissionStatus: string | null | undefined): boolean {
  if (!submissionStatus) return false;
  const st = submissionStatus.toUpperCase();
  return st === 'QUEUED' || st === 'EVALUATING' || st === 'PENDING' || st === 'CLAIMED';
}

function renderCellResultSummary(cell: GradingCell): { text: string; color: string } {
  if (isSubmissionInProgress(cell.submissionStatus)) {
    return { text: '⏳ Evaluando...', color: '#0369a1' };
  }
  if (!cell.latestSubmissionId) {
    return { text: 'Sin envío', color: '#94a3b8' };
  }
  const evStatus = (cell.evaluationStatus || '').toUpperCase();
  if (evStatus === 'COMPILE_ERROR' || cell.compileSuccess === false) {
    return { text: '⚙ Compilación', color: '#b91c1c' };
  }
  if (evStatus === 'CORRECT') {
    return {
      text: cell.totalTests > 0 ? `✓ ${cell.testsPassed}/${cell.totalTests} tests` : '✓ Superado',
      color: '#15803d',
    };
  }
  if (evStatus === 'TIMEOUT') {
    return {
      text: cell.totalTests > 0 ? `⏱ ${cell.testsPassed}/${cell.totalTests} tests` : '⏱ Timeout',
      color: '#b45309',
    };
  }
  if (evStatus === 'RUNTIME_ERROR') {
    return {
      text: cell.totalTests > 0 ? `💥 ${cell.testsPassed}/${cell.totalTests} tests` : '💥 Runtime',
      color: '#be123c',
    };
  }
  if (cell.totalTests > 0) {
    return {
      text: `${cell.testsPassed === cell.totalTests ? '✓' : '✗'} ${cell.testsPassed}/${cell.totalTests} tests`,
      color: cell.testsPassed > 0 ? '#b45309' : '#dc2626',
    };
  }
  return { text: evStatus || 'Evaluado', color: '#475569' };
}

function useModalDialog(isOpen: boolean, onClose: () => void) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };

    dialog.addEventListener('close', handleClose);

    // Fallback de light-dismiss para navegadores sin soporte nativo de closedby
    let removeFallback: (() => void) | undefined;
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onPointerDown = (e: PointerEvent) => {
        pressedOutside = e.target === dialog && isOutside(e);
      };
      const onPointerUp = (e: PointerEvent) => {
        if (pressedOutside && e.target === dialog && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      removeFallback = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (removeFallback) removeFallback();
    };
  }, []);

  return dialogRef;
}

type SortKey = 'student' | 'average' | string; // string = exerciseId
type TimelineFilter = 'ALL' | 'SUBMISSION' | 'PREVIEW';

interface RegradeTarget {
  studentId: string;
  studentName: string;
  exerciseId: string;
  exerciseTitle: string;
}

export const TeacherGradingView: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const spaceSelectId = useId();
  const collectionSelectId = useId();
  const searchInputId = useId();
  const tableCaptionId = useId();
  const timelineDialogTitleId = useId();
  const regradeDialogTitleId = useId();

  // Catálogos de selección
  const [spaces, setSpaces] = useState<TeachingSpace[]>([]);
  const [allCollections, setAllCollections] = useState<TeacherCollectionDetail[]>([]);
  const [loadingInit, setLoadingInit] = useState(true);

  const [selectedSpaceId, setSelectedSpaceId] = useState<string>(() => searchParams.get('spaceId') || '');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>(() => searchParams.get('collectionId') || '');

  // Matriz de calificación
  const [matrix, setMatrix] = useState<CollectionGradingMatrix | null>(null);
  const [loadingMatrix, setLoadingMatrix] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pesos editables en vivo
  const [weightInputs, setWeightInputs] = useState<Record<string, string>>({});
  const [savingWeights, setSavingWeights] = useState(false);
  const weightsSaveTimerRef = useRef<number | null>(null);

  // Filtro y ordenación
  const [studentSearch, setStudentSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('student');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [sortAnnouncement, setSortAnnouncement] = useState('');

  // Estado de reevaluación en curso
  const [reevaluatingBusy, setReevaluatingBusy] = useState(false);

  // Diálogo rápido de "Recalificar" celda
  const [regradeTarget, setRegradeTarget] = useState<RegradeTarget | null>(null);
  const [manualGradeInput, setManualGradeInput] = useState<string>('');
  const [savingManualGrade, setSavingManualGrade] = useState(false);

  // Diálogo de historial cronológico (envíos y pruebas)
  const [timelineTarget, setTimelineTarget] = useState<RegradeTarget | null>(null);
  const [timelineData, setTimelineData] = useState<StudentExerciseTimeline | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineFilter, setTimelineFilter] = useState<TimelineFilter>('ALL');
  const [timelineIndex, setTimelineIndex] = useState<number>(0);
  const [timelineManualInput, setTimelineManualInput] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [showWorkspaceFallback, setShowWorkspaceFallback] = useState(false);

  const closeRegradeDialog = useCallback(() => {
    setRegradeTarget(null);
  }, []);

  const closeTimelineDialog = useCallback(() => {
    setTimelineTarget(null);
    setTimelineData(null);
    setShowWorkspaceFallback(false);
  }, []);

  const regradeDialogRef = useModalDialog(Boolean(regradeTarget), closeRegradeDialog);
  const timelineDialogRef = useModalDialog(Boolean(timelineTarget), closeTimelineDialog);

  // Cargar espacios y colecciones iniciales
  useEffect(() => {
    setLoadingInit(true);
    Promise.all([api.listSpaces(), api.teacherGetCollections()])
      .then(([spList, colList]) => {
        setSpaces(spList);
        setAllCollections(colList);

        let initialSpaceId = selectedSpaceId;
        if (!initialSpaceId || !spList.some((s) => s.id === initialSpaceId)) {
          initialSpaceId = spList[0]?.id || '';
        }

        const chosenSpace = spList.find((s) => s.id === initialSpaceId);
        let initialColId = selectedCollectionId;
        if (!initialColId || !colList.some((c) => c.id === initialColId)) {
          const spaceCols = chosenSpace?.collections || [];
          const examSpaceCol = spaceCols.find((c) => c.examMode);
          const firstSpaceCol = examSpaceCol || spaceCols[0];
          const examAnyCol = colList.find((c) => c.examMode);
          initialColId = firstSpaceCol?.id || examAnyCol?.id || colList[0]?.id || '';
        }

        setSelectedSpaceId(initialSpaceId);
        setSelectedCollectionId(initialColId);
      })
      .catch((err) => setError(err.message || 'Error al cargar espacios y colecciones'))
      .finally(() => setLoadingInit(false));
  }, []);

  // Sincronizar URL query params
  useEffect(() => {
    if (!selectedSpaceId && !selectedCollectionId) return;
    const next: Record<string, string> = {};
    if (selectedSpaceId) next.spaceId = selectedSpaceId;
    if (selectedCollectionId) next.collectionId = selectedCollectionId;
    setSearchParams(next, { replace: true });
  }, [selectedSpaceId, selectedCollectionId, setSearchParams]);

  // Colecciones agrupadas según espacio seleccionado
  const { spaceCollections, otherCollections } = useMemo(() => {
    const sp = spaces.find((s) => s.id === selectedSpaceId);
    const spaceColIds = new Set((sp?.collections || []).map((c) => c.id));
    const inSpace = allCollections.filter((c) => spaceColIds.has(c.id));
    const others = allCollections.filter((c) => !spaceColIds.has(c.id));
    return { spaceCollections: inSpace, otherCollections: others };
  }, [spaces, selectedSpaceId, allCollections]);

  const handleSpaceChange = (newSpaceId: string) => {
    setSelectedSpaceId(newSpaceId);
    const sp = spaces.find((s) => s.id === newSpaceId);
    const spaceCols = sp?.collections || [];
    if (spaceCols.length > 0 && !spaceCols.some((c) => c.id === selectedCollectionId)) {
      const examCol = spaceCols.find((c) => c.examMode);
      setSelectedCollectionId((examCol || spaceCols[0]).id);
    }
  };

  // Cargar matriz de calificación
  const fetchMatrix = useCallback(
    async (silent = false) => {
      if (!selectedSpaceId || !selectedCollectionId) {
        setMatrix(null);
        return;
      }
      if (!silent) {
        setLoadingMatrix(true);
        setError(null);
      }
      try {
        const data = await api.getCollectionGradingMatrix(selectedSpaceId, selectedCollectionId);
        setMatrix(data);
        if (!silent) {
          const initialWeights: Record<string, string> = {};
          data.exercises.forEach((ex) => {
            initialWeights[ex.exerciseId] = String(ex.weight);
          });
          setWeightInputs(initialWeights);
        }
      } catch (err: any) {
        if (!silent) {
          setError(err.message || 'Error al cargar la tabla de calificaciones');
        }
      } finally {
        if (!silent) {
          setLoadingMatrix(false);
        }
      }
    },
    [selectedSpaceId, selectedCollectionId]
  );

  useEffect(() => {
    fetchMatrix(false);
  }, [fetchMatrix]);

  // Polling automático mientras haya envíos en cola o evaluándose
  const hasQueuedSubmissions = useMemo(() => {
    if (!matrix) return false;
    return matrix.students.some((st) =>
      Object.values(st.cells).some((cell) => isSubmissionInProgress(cell.submissionStatus))
    );
  }, [matrix]);

  useEffect(() => {
    if (!hasQueuedSubmissions) return;
    const timer = window.setInterval(() => {
      fetchMatrix(true);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [hasQueuedSubmissions, fetchMatrix]);

  // Pesos numéricos efectivos y cálculo reactivo de medias
  const numericWeights = useMemo(() => {
    const map: Record<string, number> = {};
    if (!matrix) return map;
    for (const ex of matrix.exercises) {
      const raw = weightInputs[ex.exerciseId];
      const parsed = raw !== undefined ? parseFloat(raw.replace(',', '.')) : ex.weight;
      map[ex.exerciseId] = !Number.isNaN(parsed) && parsed >= 0 ? parsed : 0;
    }
    return map;
  }, [matrix, weightInputs]);

  const computedGrades = useMemo(() => {
    if (!matrix) {
      return {
        weightPctByEx: {} as Record<string, number>,
        studentAvgById: {} as Record<string, number>,
        exerciseAvgById: {} as Record<string, number>,
        totalAverage: 0,
        areWeightsEqual: true,
      };
    }

    const exercises = matrix.exercises;
    const students = matrix.students;
    let rawWeightSum = 0;
    const distinctWeights = new Set<number>();

    for (const ex of exercises) {
      const w = numericWeights[ex.exerciseId] ?? ex.weight ?? 1;
      distinctWeights.add(Math.round(w * 10000));
      if (w > 0) rawWeightSum += w;
    }

    const fallbackEqual = rawWeightSum <= 0 && exercises.length > 0;
    const effectiveSum = fallbackEqual ? exercises.length : rawWeightSum;

    const weightPctByEx: Record<string, number> = {};
    for (const ex of exercises) {
      const w = fallbackEqual ? 1 : Math.max(0, numericWeights[ex.exerciseId] ?? 1);
      weightPctByEx[ex.exerciseId] = effectiveSum > 0 ? (w / effectiveSum) * 100 : 0;
    }

    const sumByExercise: Record<string, number> = {};
    for (const ex of exercises) {
      sumByExercise[ex.exerciseId] = 0;
    }

    const studentAvgById: Record<string, number> = {};
    let sumStudentUnrounded = 0;

    for (const st of students) {
      let weightedSum = 0;
      for (const ex of exercises) {
        const cell = st.cells[ex.exerciseId];
        const grade = cell ? cell.effectiveGrade : 0;
        sumByExercise[ex.exerciseId] += grade;
        const w = fallbackEqual ? 1 : Math.max(0, numericWeights[ex.exerciseId] ?? 1);
        weightedSum += w * grade;
      }
      const unrounded = effectiveSum > 0 ? weightedSum / effectiveSum : 0;
      sumStudentUnrounded += unrounded;
      studentAvgById[st.studentId] = Math.round(unrounded * 100) / 100;
    }

    const exerciseAvgById: Record<string, number> = {};
    const studentCount = students.length;
    for (const ex of exercises) {
      exerciseAvgById[ex.exerciseId] =
        studentCount > 0 ? Math.round((sumByExercise[ex.exerciseId] / studentCount) * 100) / 100 : 0;
    }

    const totalAverage =
      studentCount > 0 && exercises.length > 0
        ? Math.round((sumStudentUnrounded / studentCount) * 100) / 100
        : 0;

    const areWeightsEqual =
      distinctWeights.size <= 1 && (exercises.length === 0 || (numericWeights[exercises[0].exerciseId] ?? 1) === 1);

    return {
      weightPctByEx,
      studentAvgById,
      exerciseAvgById,
      totalAverage,
      areWeightsEqual,
    };
  }, [matrix, numericWeights]);

  // Persistir pesos con debounce
  const persistWeightsDebounced = useCallback(
    (nextInputs: Record<string, string>) => {
      if (!selectedSpaceId || !selectedCollectionId || !matrix) return;
      if (weightsSaveTimerRef.current) {
        window.clearTimeout(weightsSaveTimerRef.current);
      }
      weightsSaveTimerRef.current = window.setTimeout(async () => {
        const payload: Record<string, number> = {};
        for (const ex of matrix.exercises) {
          const parsed = parseFloat((nextInputs[ex.exerciseId] ?? '1').replace(',', '.'));
          payload[ex.exerciseId] = !Number.isNaN(parsed) && parsed >= 0 ? parsed : 0;
        }
        setSavingWeights(true);
        try {
          await api.updateCollectionGradingWeights(selectedSpaceId, selectedCollectionId, payload);
        } catch (err) {
          console.error('Error guardando ponderaciones:', err);
        } finally {
          setSavingWeights(false);
        }
      }, 450);
    },
    [selectedSpaceId, selectedCollectionId, matrix]
  );

  useEffect(() => {
    return () => {
      if (weightsSaveTimerRef.current) {
        window.clearTimeout(weightsSaveTimerRef.current);
      }
    };
  }, []);

  const handleWeightChange = (exerciseId: string, rawValue: string) => {
    const next = { ...weightInputs, [exerciseId]: rawValue };
    setWeightInputs(next);
    persistWeightsDebounced(next);
  };

  const handleEqualizeWeights = async () => {
    if (!matrix || !selectedSpaceId || !selectedCollectionId) return;
    if (weightsSaveTimerRef.current) {
      window.clearTimeout(weightsSaveTimerRef.current);
    }
    const equalInputs: Record<string, string> = {};
    matrix.exercises.forEach((ex) => {
      equalInputs[ex.exerciseId] = '1';
    });
    setWeightInputs(equalInputs);
    setSavingWeights(true);
    try {
      await api.updateCollectionGradingWeights(selectedSpaceId, selectedCollectionId, {});
    } catch (err) {
      console.error('Error igualando ponderaciones:', err);
    } finally {
      setSavingWeights(false);
    }
  };

  // Ordenación y filtrado de filas
  const handleSort = (key: SortKey, label: string) => {
    let nextDir: 'asc' | 'desc' = 'asc';
    if (sortKey === key) {
      nextDir = sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      nextDir = key === 'student' ? 'asc' : 'desc';
    }
    setSortKey(key);
    setSortDir(nextDir);
    setSortAnnouncement(`Ordenado por ${label}, ${nextDir === 'asc' ? 'ascendente' : 'descendente'}`);
  };

  const displayedStudents = useMemo(() => {
    if (!matrix) return [];
    const term = studentSearch.trim().toLowerCase();
    const filtered = term
      ? matrix.students.filter(
          (s) =>
            (s.fullName || '').toLowerCase().includes(term) ||
            (s.username || '').toLowerCase().includes(term)
        )
      : matrix.students;

    const factor = sortDir === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortKey === 'student') {
        return factor * studentCollator.compare(a.fullName || a.username, b.fullName || b.username);
      }
      if (sortKey === 'average') {
        const diff = (computedGrades.studentAvgById[a.studentId] ?? 0) - (computedGrades.studentAvgById[b.studentId] ?? 0);
        if (diff !== 0) return factor * diff;
        return studentCollator.compare(a.fullName || a.username, b.fullName || b.username);
      }
      const gradeA = a.cells[sortKey]?.effectiveGrade ?? 0;
      const gradeB = b.cells[sortKey]?.effectiveGrade ?? 0;
      if (gradeA !== gradeB) return factor * (gradeA - gradeB);
      return studentCollator.compare(a.fullName || a.username, b.fullName || b.username);
    });
  }, [matrix, studentSearch, sortKey, sortDir, computedGrades.studentAvgById]);

  // Acciones de recalificación automática y manual
  const getCellFromMatrix = useCallback(
    (studentId: string, exerciseId: string): GradingCell | undefined => {
      const row = matrix?.students.find((s) => s.studentId === studentId);
      return row?.cells[exerciseId];
    },
    [matrix]
  );

  const openRegradeCell = (target: RegradeTarget) => {
    const cell = getCellFromMatrix(target.studentId, target.exerciseId);
    setManualGradeInput(
      cell ? (cell.manualGrade !== null ? String(cell.manualGrade) : String(cell.autoGrade)) : '0'
    );
    setRegradeTarget(target);
  };

  const handleSaveManualGrade = async (
    studentId: string,
    exerciseId: string,
    rawVal: string | null,
    closeAfter = true
  ) => {
    if (!selectedSpaceId || !selectedCollectionId) return;

    let parsed: number | null = null;
    if (rawVal !== null) {
      const num = parseFloat(rawVal.replace(',', '.'));
      if (Number.isNaN(num) || num < 0 || num > 10) {
        alert('Introduce una nota válida entre 0 y 10.');
        return;
      }
      parsed = Math.round(num * 100) / 100;
    }

    setSavingManualGrade(true);
    try {
      await api.setManualExerciseGrade(selectedSpaceId, selectedCollectionId, studentId, exerciseId, parsed);
      await fetchMatrix(true);
      if (closeAfter) {
        setRegradeTarget(null);
      }
    } catch (err: any) {
      alert(err.message || 'Error al guardar la nota');
    } finally {
      setSavingManualGrade(false);
    }
  };

  const handleReevaluateScope = async (params?: { studentId?: string; exerciseId?: string; label?: string }) => {
    if (!selectedSpaceId || !selectedCollectionId) return;
    setReevaluatingBusy(true);
    try {
      const res = await api.bulkReevaluateCollectionGrading(selectedSpaceId, selectedCollectionId, {
        studentId: params?.studentId,
        exerciseId: params?.exerciseId,
      });
      if (res.queuedCount === 0) {
        alert('No hay envíos para reevaluar en la selección indicada.');
      } else {
        await fetchMatrix(true);
      }
    } catch (err: any) {
      alert(err.message || 'Error al encolar reevaluación');
    } finally {
      setReevaluatingBusy(false);
    }
  };

  const handleReevaluateSingleSubmission = async (submissionId: string) => {
    setReevaluatingBusy(true);
    try {
      await api.reevaluate(submissionId, 'COLLECTION_GRADING_REEVALUATE');
      await fetchMatrix(true);
      if (timelineTarget) {
        const refreshed = await api.getStudentExerciseTimeline(timelineTarget.studentId, timelineTarget.exerciseId);
        setTimelineData(refreshed);
      }
    } catch (err: any) {
      alert(err.message || 'Error al reevaluar el envío');
    } finally {
      setReevaluatingBusy(false);
    }
  };

  // Abrir diálogo de historial cronológico
  const openTimeline = async (target: RegradeTarget) => {
    const cell = getCellFromMatrix(target.studentId, target.exerciseId);
    setTimelineManualInput(
      cell ? (cell.manualGrade !== null ? String(cell.manualGrade) : String(cell.autoGrade)) : '0'
    );
    setTimelineTarget(target);
    setTimelineLoading(true);
    setTimelineFilter('ALL');
    setShowWorkspaceFallback(false);
    setCopiedCode(false);

    try {
      const data = await api.getStudentExerciseTimeline(target.studentId, target.exerciseId);
      setTimelineData(data);
      const startIdx = data.latestSubmissionIndex >= 0 ? data.latestSubmissionIndex : Math.max(0, data.events.length - 1);
      setTimelineIndex(startIdx);
    } catch (err: any) {
      alert(err.message || 'Error al cargar el historial del alumno');
      setTimelineTarget(null);
    } finally {
      setTimelineLoading(false);
    }
  };

  // Eventos filtrados en el diálogo de historial
  const filteredTimelineEvents = useMemo<TimelineEvent[]>(() => {
    if (!timelineData) return [];
    if (timelineFilter === 'ALL') return timelineData.events;
    return timelineData.events.filter((ev) => ev.eventType === timelineFilter);
  }, [timelineData, timelineFilter]);

  const latestSubmissionEventId = useMemo<string | null>(() => {
    if (!timelineData) return null;
    for (let i = timelineData.events.length - 1; i >= 0; i--) {
      if (timelineData.events[i].eventType === 'SUBMISSION') {
        return timelineData.events[i].id;
      }
    }
    return null;
  }, [timelineData]);

  const handleChangeTimelineFilter = (nextFilter: TimelineFilter) => {
    setTimelineFilter(nextFilter);
    setShowWorkspaceFallback(false);
    if (!timelineData) {
      setTimelineIndex(0);
      return;
    }
    const list =
      nextFilter === 'ALL'
        ? timelineData.events
        : timelineData.events.filter((ev) => ev.eventType === nextFilter);
    if (list.length === 0) {
      setTimelineIndex(0);
      return;
    }
    if (latestSubmissionEventId) {
      const idx = list.findIndex((ev) => ev.id === latestSubmissionEventId);
      if (idx >= 0) {
        setTimelineIndex(idx);
        return;
      }
    }
    setTimelineIndex(list.length - 1);
  };

  const safeTimelineIndex = filteredTimelineEvents.length > 0
    ? Math.min(Math.max(0, timelineIndex), filteredTimelineEvents.length - 1)
    : 0;

  const currentTimelineEvent: TimelineEvent | null =
    filteredTimelineEvents.length > 0 ? filteredTimelineEvents[safeTimelineIndex] : null;

  // Navegación con flechas del teclado dentro del diálogo de historial
  useEffect(() => {
    if (!timelineTarget || filteredTimelineEvents.length <= 1) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setTimelineIndex((prev) => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setTimelineIndex((prev) => Math.min(filteredTimelineEvents.length - 1, prev + 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [timelineTarget, filteredTimelineEvents.length]);

  // Exportar CSV
  const handleExportCsv = () => {
    if (!matrix) return;
    const escapeCsv = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const headers = [
      'Alumno',
      'Usuario',
      ...matrix.exercises.map(
        (ex) => `${ex.orderIndex}. ${ex.exerciseTitle} (${Math.round(computedGrades.weightPctByEx[ex.exerciseId] || 0)}%)`
      ),
      'Nota media',
    ];

    const rows: string[][] = [headers.map(escapeCsv)];
    for (const st of displayedStudents) {
      const row = [
        escapeCsv(st.fullName || st.username),
        escapeCsv(st.username),
        ...matrix.exercises.map((ex) => {
          const cell = st.cells[ex.exerciseId];
          return escapeCsv(formatGrade(cell ? cell.effectiveGrade : 0));
        }),
        escapeCsv(formatGrade(computedGrades.studentAvgById[st.studentId] ?? 0)),
      ];
      rows.push(row);
    }

    rows.push([
      escapeCsv('Media ejercicio'),
      escapeCsv(''),
      ...matrix.exercises.map((ex) => escapeCsv(formatGrade(computedGrades.exerciseAvgById[ex.exerciseId] ?? 0))),
      escapeCsv(formatGrade(computedGrades.totalAverage)),
    ]);

    const csvContent = '\uFEFF' + rows.map((r) => r.join(';')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `calificaciones-${matrix.collectionSlug}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown size={13} aria-hidden="true" style={{ opacity: 0.45, flexShrink: 0 }} />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp size={13} aria-hidden="true" style={{ color: '#2563eb', flexShrink: 0 }} />
    ) : (
      <ArrowDown size={13} aria-hidden="true" style={{ color: '#2563eb', flexShrink: 0 }} />
    );
  };

  const activeRegradeCell = regradeTarget
    ? getCellFromMatrix(regradeTarget.studentId, regradeTarget.exerciseId)
    : undefined;

  const activeTimelineCell = timelineTarget
    ? getCellFromMatrix(timelineTarget.studentId, timelineTarget.exerciseId)
    : undefined;

  const subEventsCount = useMemo(
    () => (timelineData ? timelineData.events.filter((e) => e.eventType === 'SUBMISSION').length : 0),
    [timelineData]
  );
  const previewEventsCount = useMemo(
    () => (timelineData ? timelineData.events.filter((e) => e.eventType === 'PREVIEW').length : 0),
    [timelineData]
  );

  return (
    <div style={{ maxWidth: 1480, margin: '0 auto', padding: '1rem 1rem 3rem' }}>
      <div role="status" className="visually-hidden">
        {sortAnnouncement}
      </div>

      {/* Barra de controles */}
      <div
        className="card"
        style={{
          padding: '0.75rem 1rem',
          marginBottom: '1rem',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.75rem', flexWrap: 'wrap', flex: 1 }}>
          <div style={{ minWidth: 200 }}>
            <label
              htmlFor={spaceSelectId}
              style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '0.25rem' }}
            >
              Espacio
            </label>
            <select
              id={spaceSelectId}
              className="input-field"
              value={selectedSpaceId}
              onChange={(e) => handleSpaceChange(e.target.value)}
              disabled={loadingInit || spaces.length === 0}
              style={{ padding: '0.4rem 0.6rem', fontSize: '0.8125rem' }}
            >
              {spaces.length === 0 ? (
                <option value="">Sin espacios</option>
              ) : (
                spaces.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div style={{ minWidth: 240 }}>
            <label
              htmlFor={collectionSelectId}
              style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '0.25rem' }}
            >
              Colección
            </label>
            <select
              id={collectionSelectId}
              className="input-field"
              value={selectedCollectionId}
              onChange={(e) => setSelectedCollectionId(e.target.value)}
              disabled={loadingInit || allCollections.length === 0}
              style={{ padding: '0.4rem 0.6rem', fontSize: '0.8125rem' }}
            >
              {allCollections.length === 0 && <option value="">Sin colecciones</option>}
              {spaceCollections.length > 0 && (
                <optgroup label="Asignadas al espacio">
                  {spaceCollections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.examMode ? '🔒 ' : ''}
                      {c.title}
                    </option>
                  ))}
                </optgroup>
              )}
              {otherCollections.length > 0 && (
                <optgroup label={spaceCollections.length > 0 ? 'Otras colecciones' : 'Colecciones'}>
                  {otherCollections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.examMode ? '🔒 ' : ''}
                      {c.title}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div style={{ minWidth: 190 }}>
            <label
              htmlFor={searchInputId}
              style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#475569', marginBottom: '0.25rem' }}
            >
              Alumno
            </label>
            <div style={{ position: 'relative' }}>
              <Search
                size={14}
                aria-hidden="true"
                style={{ position: 'absolute', left: '0.55rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
              />
              <input
                id={searchInputId}
                type="search"
                className="input-field"
                placeholder="Buscar..."
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                style={{ padding: '0.4rem 0.6rem 0.4rem 1.85rem', fontSize: '0.8125rem' }}
              />
            </div>
          </div>
        </div>

        {/* KPIs compactos y acciones */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {matrix && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.625rem',
                padding: '0.35rem 0.75rem',
                borderRadius: '0.5rem',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                fontSize: '0.8125rem',
              }}
            >
              <span style={{ color: '#475569' }}>
                Alumnos: <strong style={{ color: '#0f172a' }}>{matrix.students.length}</strong>
              </span>
              <span style={{ color: '#cbd5e1' }}>|</span>
              <span style={{ color: '#475569' }}>
                Media total:{' '}
                <strong style={{ color: '#1d4ed8', fontSize: '0.9rem' }}>
                  {formatGrade(computedGrades.totalAverage)}
                </strong>
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleEqualizeWeights}
            disabled={!matrix || computedGrades.areWeightsEqual || savingWeights}
            className="btn-secondary grading-action-btn"
            style={{ padding: '0.4rem 0.65rem', fontSize: '0.78rem', gap: '0.35rem' }}
          >
            <Scale size={14} aria-hidden="true" /> Igualar pesos
          </button>

          <button
            type="button"
            onClick={() => handleReevaluateScope()}
            disabled={!matrix || reevaluatingBusy || matrix.students.length === 0}
            className="btn-secondary grading-action-btn"
            style={{ padding: '0.4rem 0.65rem', fontSize: '0.78rem', gap: '0.35rem' }}
          >
            <Zap size={14} aria-hidden="true" /> Recalificar todo
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!matrix || matrix.students.length === 0}
            className="btn-secondary grading-action-btn"
            style={{ padding: '0.4rem 0.65rem', fontSize: '0.78rem', gap: '0.35rem' }}
          >
            <Download size={14} aria-hidden="true" /> CSV
          </button>

          <button
            type="button"
            onClick={() => fetchMatrix(false)}
            disabled={loadingMatrix}
            className="btn-secondary grading-action-btn"
            style={{ padding: '0.4rem 0.65rem', fontSize: '0.78rem', gap: '0.35rem' }}
          >
            <RotateCw size={14} aria-hidden="true" className={loadingMatrix || hasQueuedSubmissions ? 'animate-spin' : ''} />
            Actualizar
          </button>
        </div>
      </div>

      {/* Tabla principal */}
      {loadingInit || loadingMatrix ? (
        <div className="card" style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
          Cargando calificaciones...
        </div>
      ) : error ? (
        <div className="card" style={{ padding: '2rem', textAlign: 'center', color: '#dc2626' }}>
          <div>{error}</div>
          <button
            type="button"
            onClick={() => fetchMatrix(false)}
            className="btn-secondary"
            style={{ marginTop: '0.75rem' }}
          >
            Reintentar
          </button>
        </div>
      ) : !matrix ? (
        <div className="card" style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
          Selecciona un espacio y una colección.
        </div>
      ) : matrix.exercises.length === 0 ? (
        <div className="card" style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
          La colección seleccionada no contiene ejercicios.
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={tableCaptionId}
            className="grading-table-wrapper"
          >
            <table className="grading-table">
              <caption id={tableCaptionId} className="visually-hidden">
                {matrix.spaceName} — {matrix.collectionTitle}
              </caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky-col-left"
                    aria-sort={
                      sortKey === 'student'
                        ? sortDir === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : undefined
                    }
                    style={{
                      minWidth: 210,
                      maxWidth: 260,
                      padding: '0.6rem 0.75rem',
                      borderBottom: '2px solid #cbd5e1',
                      textAlign: 'left',
                      verticalAlign: 'middle',
                      color: '#334155',
                    }}
                  >
                    <button
                      type="button"
                      className="grading-sort-btn"
                      aria-description="Ordenable"
                      onClick={() => handleSort('student', 'Alumno')}
                    >
                      <span>Alumno</span>
                      {renderSortIcon('student')}
                    </button>
                  </th>

                  {matrix.exercises.map((ex) => {
                    const weightPct = computedGrades.weightPctByEx[ex.exerciseId] ?? 0;
                    const weightInputId = `weight-${ex.exerciseId}`;
                    return (
                      <th
                        key={ex.exerciseId}
                        scope="col"
                        aria-sort={
                          sortKey === ex.exerciseId
                            ? sortDir === 'asc'
                              ? 'ascending'
                              : 'descending'
                            : undefined
                        }
                        style={{
                          minWidth: 185,
                          padding: '0.5rem 0.65rem',
                          backgroundColor: '#f8fafc',
                          borderBottom: '2px solid #cbd5e1',
                          borderRight: '1px solid #e2e8f0',
                          verticalAlign: 'top',
                          color: '#1e293b',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.25rem' }}>
                          <button
                            type="button"
                            className="grading-sort-btn"
                            aria-description="Ordenable"
                            onClick={() => handleSort(ex.exerciseId, ex.exerciseTitle)}
                            style={{ flex: 1, minWidth: 0 }}
                          >
                            <span
                              style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                display: 'block',
                              }}
                              title={`${ex.orderIndex}. ${ex.exerciseTitle}`}
                            >
                              {ex.orderIndex}. {ex.exerciseTitle}
                            </span>
                            {renderSortIcon(ex.exerciseId)}
                          </button>

                          <button
                            type="button"
                            className="btn-table-action grading-action-btn"
                            aria-label={`Recalificar todos los envíos de ${ex.exerciseTitle}`}
                            title="Recalificar todos en este ejercicio"
                            disabled={reevaluatingBusy}
                            onClick={() => handleReevaluateScope({ exerciseId: ex.exerciseId })}
                            style={{ padding: '0.22rem 0.38rem', flexShrink: 0 }}
                          >
                            <Zap size={12} aria-hidden="true" />
                          </button>
                        </div>

                        <div
                          style={{
                            marginTop: '0.35rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            color: '#64748b',
                          }}
                        >
                          <label htmlFor={weightInputId}>Peso:</label>
                          <input
                            id={weightInputId}
                            type="number"
                            min="0"
                            step="0.1"
                            value={weightInputs[ex.exerciseId] ?? String(ex.weight)}
                            onChange={(e) => handleWeightChange(ex.exerciseId, e.target.value)}
                            style={{
                              width: 58,
                              padding: '0.15rem 0.35rem',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              border: '1px solid #cbd5e1',
                              borderRadius: '0.3rem',
                              backgroundColor: '#ffffff',
                              color: '#0f172a',
                              textAlign: 'center',
                            }}
                          />
                          <span
                            style={{
                              padding: '0.1rem 0.35rem',
                              borderRadius: '9999px',
                              backgroundColor: '#e2e8f0',
                              color: '#334155',
                              fontSize: '0.6875rem',
                              fontWeight: 700,
                            }}
                          >
                            {Math.round(weightPct)}%
                          </span>
                        </div>
                      </th>
                    );
                  })}

                  <th
                    scope="col"
                    className="sticky-col-right"
                    aria-sort={
                      sortKey === 'average'
                        ? sortDir === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : undefined
                    }
                    style={{
                      minWidth: 118,
                      padding: '0.6rem 0.75rem',
                      borderBottom: '2px solid #cbd5e1',
                      textAlign: 'center',
                      verticalAlign: 'middle',
                      color: '#0f172a',
                    }}
                  >
                    <button
                      type="button"
                      className="grading-sort-btn"
                      aria-description="Ordenable"
                      onClick={() => handleSort('average', 'Nota media')}
                      style={{ justifyContent: 'center', width: '100%' }}
                    >
                      <span>Nota media</span>
                      {renderSortIcon('average')}
                    </button>
                  </th>
                </tr>
              </thead>

              <tbody>
                {displayedStudents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={matrix.exercises.length + 2}
                      style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}
                    >
                      No hay alumnos que coincidan con el filtro.
                    </td>
                  </tr>
                ) : (
                  displayedStudents.map((st) => {
                    const studentAvg = computedGrades.studentAvgById[st.studentId] ?? 0;
                    const studentHasAnyActivity = Object.values(st.cells).some(
                      (c) => Boolean(c.latestSubmissionId) || c.manualGrade !== null
                    );
                    const avgColors = getGradeColorStyle(studentAvg, studentHasAnyActivity);

                    return (
                      <tr key={st.studentId}>
                        <th
                          scope="row"
                          className="sticky-col-left"
                          style={{
                            padding: '0.5rem 0.75rem',
                            borderBottom: '1px solid #e2e8f0',
                            textAlign: 'left',
                            fontWeight: 600,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                            {st.avatarUrl ? (
                              <img
                                src={st.avatarUrl}
                                alt=""
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: '50%',
                                  objectFit: 'cover',
                                  border: '1px solid #cbd5e1',
                                  flexShrink: 0,
                                }}
                              />
                            ) : (
                              <div
                                aria-hidden="true"
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: '50%',
                                  backgroundColor: '#e2e8f0',
                                  color: '#475569',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontWeight: 700,
                                  fontSize: '0.75rem',
                                  flexShrink: 0,
                                }}
                              >
                                {(st.fullName || st.username || '?').charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  color: '#0f172a',
                                  fontSize: '0.8125rem',
                                  fontWeight: 600,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                                title={st.fullName || st.username}
                              >
                                {st.fullName || st.username}
                              </div>
                              <div
                                style={{
                                  color: '#64748b',
                                  fontSize: '0.7rem',
                                  fontWeight: 400,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {st.username}
                              </div>
                            </div>
                          </div>
                        </th>

                        {matrix.exercises.map((ex) => {
                          const cell: GradingCell = st.cells[ex.exerciseId] || {
                            exerciseId: ex.exerciseId,
                            latestSubmissionId: null,
                            latestSubmittedAt: null,
                            attemptNumber: null,
                            language: null,
                            submissionStatus: null,
                            evaluationStatus: null,
                            compileSuccess: null,
                            testsPassed: 0,
                            totalTests: ex.configuredTotalTests,
                            submissionCount: 0,
                            previewCount: 0,
                            autoGrade: 0,
                            manualGrade: null,
                            effectiveGrade: 0,
                          };

                          const hasSubOrManual = Boolean(cell.latestSubmissionId) || cell.manualGrade !== null;
                          const gradeStyle = getGradeColorStyle(cell.effectiveGrade, hasSubOrManual);
                          const summary = renderCellResultSummary(cell);
                          const target: RegradeTarget = {
                            studentId: st.studentId,
                            studentName: st.fullName || st.username,
                            exerciseId: ex.exerciseId,
                            exerciseTitle: ex.exerciseTitle,
                          };

                          return (
                            <td
                              key={ex.exerciseId}
                              style={{
                                padding: '0.35rem 0.5rem',
                                borderBottom: '1px solid #e2e8f0',
                                borderRight: '1px solid #f1f5f9',
                                verticalAlign: 'middle',
                              }}
                            >
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                <button
                                  type="button"
                                  className="grading-cell-trigger"
                                  aria-label={`Historial de ${st.fullName || st.username} en ${ex.exerciseTitle}: nota ${formatGrade(cell.effectiveGrade)}, ${summary.text}`}
                                  onClick={() => openTimeline(target)}
                                  style={{
                                    width: '100%',
                                    border: '1px solid #e2e8f0',
                                    borderRadius: '0.4rem',
                                    backgroundColor: '#ffffff',
                                    padding: '0.35rem 0.45rem',
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '0.2rem',
                                    transition: 'border-color 0.12s ease, background-color 0.12s ease',
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.borderColor = '#93c5fd';
                                    e.currentTarget.style.backgroundColor = '#f8fafc';
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.borderColor = '#e2e8f0';
                                    e.currentTarget.style.backgroundColor = '#ffffff';
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem' }}>
                                    <span
                                      style={{
                                        padding: '0.1rem 0.42rem',
                                        borderRadius: '0.3rem',
                                        fontSize: '0.8125rem',
                                        fontWeight: 800,
                                        backgroundColor: gradeStyle.bg,
                                        color: gradeStyle.color,
                                        border: `1px solid ${gradeStyle.border}`,
                                      }}
                                    >
                                      {formatGrade(cell.effectiveGrade)}
                                    </span>

                                    <span
                                      style={{
                                        fontSize: '0.72rem',
                                        fontWeight: 600,
                                        color: summary.color,
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      {summary.text}
                                    </span>
                                  </div>

                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: '0.25rem',
                                      fontSize: '0.68rem',
                                      color: '#64748b',
                                    }}
                                  >
                                    <span>
                                      {cell.submissionCount} env · {cell.previewCount} pru
                                    </span>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                                      {cell.manualGrade !== null && (
                                        <span
                                          style={{
                                            backgroundColor: '#ede9fe',
                                            color: '#6d28d9',
                                            fontWeight: 700,
                                            padding: '0 0.28rem',
                                            borderRadius: '0.2rem',
                                            fontSize: '0.64rem',
                                          }}
                                        >
                                          Manual
                                        </span>
                                      )}
                                      {cell.latestSubmittedAt && (
                                        <span>{formatShortTime(cell.latestSubmittedAt)}</span>
                                      )}
                                    </span>
                                  </div>
                                </button>

                                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                  <button
                                    type="button"
                                    className="grading-action-btn"
                                    aria-label={`Recalificar ${st.fullName || st.username} en ${ex.exerciseTitle}`}
                                    onClick={() => openRegradeCell(target)}
                                    style={{
                                      border: '1px solid #cbd5e1',
                                      backgroundColor: '#f8fafc',
                                      color: '#334155',
                                      borderRadius: '0.3rem',
                                      padding: '0.15rem 0.45rem',
                                      minBlockSize: 24,
                                      fontSize: '0.6875rem',
                                      fontWeight: 600,
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '0.25rem',
                                    }}
                                  >
                                    Recalificar
                                  </button>
                                </div>
                              </div>
                            </td>
                          );
                        })}

                        <td
                          className="sticky-col-right"
                          style={{
                            padding: '0.5rem 0.75rem',
                            borderBottom: '1px solid #e2e8f0',
                            textAlign: 'center',
                            verticalAlign: 'middle',
                          }}
                        >
                          <span
                            style={{
                              display: 'inline-block',
                              minWidth: 56,
                              padding: '0.25rem 0.55rem',
                              borderRadius: '0.375rem',
                              fontWeight: 800,
                              fontSize: '0.875rem',
                              backgroundColor: avgColors.bg,
                              color: avgColors.color,
                              border: `1px solid ${avgColors.border}`,
                            }}
                          >
                            {formatGrade(studentAvg)}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>

              <tfoot>
                <tr>
                  <th
                    scope="row"
                    className="sticky-col-left"
                    style={{
                      padding: '0.65rem 0.75rem',
                      borderTop: '2px solid #94a3b8',
                      textAlign: 'left',
                      fontWeight: 800,
                      color: '#0f172a',
                    }}
                  >
                    Media ejercicio
                  </th>

                  {matrix.exercises.map((ex) => {
                    const exAvg = computedGrades.exerciseAvgById[ex.exerciseId] ?? 0;
                    return (
                      <td
                        key={ex.exerciseId}
                        style={{
                          padding: '0.65rem 0.65rem',
                          borderTop: '2px solid #94a3b8',
                          borderRight: '1px solid #cbd5e1',
                          backgroundColor: '#f1f5f9',
                          textAlign: 'center',
                          fontWeight: 800,
                          fontSize: '0.875rem',
                          color: '#0f172a',
                        }}
                      >
                        {formatGrade(exAvg)}
                      </td>
                    );
                  })}

                  <td
                    className="sticky-col-right"
                    style={{
                      padding: '0.65rem 0.75rem',
                      borderTop: '2px solid #94a3b8',
                      textAlign: 'center',
                      fontWeight: 900,
                      fontSize: '0.9375rem',
                      color: '#1e3a8a',
                    }}
                  >
                    {formatGrade(computedGrades.totalAverage)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* DIÁLOGO RÁPIDO DE RECALIFICAR CELDA */}
      <dialog
        ref={regradeDialogRef}
        aria-labelledby={regradeDialogTitleId}
        className="grading-dialog"
        {...({ closedby: 'any' } as any)}
        style={{ width: '92vw', maxWidth: 420 }}
      >
        {regradeTarget && (
          <div>
            <div
              style={{
                padding: '0.875rem 1.125rem',
                borderBottom: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <h1 id={regradeDialogTitleId} style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: '#0f172a' }}>
                {regradeTarget.studentName} · {regradeTarget.exerciseTitle}
              </h1>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={closeRegradeDialog}
                className="btn-table-action grading-action-btn"
                style={{ padding: '0.25rem 0.4rem' }}
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            <div style={{ padding: '1rem 1.125rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <button
                  type="button"
                  disabled={!activeRegradeCell?.latestSubmissionId || reevaluatingBusy}
                  onClick={async () => {
                    await handleReevaluateScope({
                      studentId: regradeTarget.studentId,
                      exerciseId: regradeTarget.exerciseId,
                    });
                    closeRegradeDialog();
                  }}
                  className="btn-primary grading-action-btn"
                  style={{ width: '100%', justifyContent: 'center', fontSize: '0.8125rem', padding: '0.5rem 0.75rem' }}
                >
                  <Zap size={15} aria-hidden="true" />
                  {activeRegradeCell?.latestSubmissionId
                    ? 'Reevaluar último envío con tests actuales'
                    : 'Sin envío para reevaluar en runner'}
                </button>
              </div>

              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.875rem' }}>
                <label
                  htmlFor="cell-manual-grade-input"
                  style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}
                >
                  Nota manual (0 – 10)
                  {activeRegradeCell && (
                    <span style={{ fontWeight: 500, color: '#64748b', marginLeft: '0.4rem' }}>
                      (Automática: {formatGrade(activeRegradeCell.autoGrade)})
                    </span>
                  )}
                </label>

                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <input
                    id="cell-manual-grade-input"
                    type="number"
                    min="0"
                    max="10"
                    step="0.01"
                    className="input-field"
                    value={manualGradeInput}
                    onChange={(e) => setManualGradeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveManualGrade(
                          regradeTarget.studentId,
                          regradeTarget.exerciseId,
                          manualGradeInput,
                          true
                        );
                      }
                    }}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    disabled={savingManualGrade}
                    onClick={() =>
                      handleSaveManualGrade(
                        regradeTarget.studentId,
                        regradeTarget.exerciseId,
                        manualGradeInput,
                        true
                      )
                    }
                    className="btn-primary grading-action-btn"
                    style={{ fontSize: '0.8125rem', padding: '0.48rem 0.85rem' }}
                  >
                    Guardar
                  </button>
                </div>

                {activeRegradeCell?.manualGrade !== null && activeRegradeCell?.manualGrade !== undefined && (
                  <button
                    type="button"
                    disabled={savingManualGrade}
                    onClick={() =>
                      handleSaveManualGrade(
                        regradeTarget.studentId,
                        regradeTarget.exerciseId,
                        null,
                        true
                      )
                    }
                    className="btn-secondary grading-action-btn"
                    style={{ marginTop: '0.6rem', width: '100%', justifyContent: 'center', fontSize: '0.78rem' }}
                  >
                    Restaurar nota automática ({formatGrade(activeRegradeCell.autoGrade)})
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </dialog>

      {/* DIÁLOGO DE HISTORIAL DE ENVÍOS Y PRUEBAS */}
      <dialog
        ref={timelineDialogRef}
        aria-labelledby={timelineDialogTitleId}
        className="grading-dialog"
        {...({ closedby: 'any' } as any)}
        style={{ width: '94vw', maxWidth: 960, maxHeight: '90vh' }}
      >
        {timelineTarget && (
          <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '90vh', overflow: 'hidden' }}>
            {/* Cabecera del diálogo */}
            <div
              style={{
                padding: '0.875rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.75rem',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <h1 id={timelineDialogTitleId} style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                  {timelineTarget.studentName} · {timelineTarget.exerciseTitle}
                </h1>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <label htmlFor="timeline-manual-grade" style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>
                    Nota:
                  </label>
                  <input
                    id="timeline-manual-grade"
                    type="number"
                    min="0"
                    max="10"
                    step="0.01"
                    value={timelineManualInput}
                    onChange={(e) => setTimelineManualInput(e.target.value)}
                    style={{
                      width: 68,
                      padding: '0.22rem 0.4rem',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      borderRadius: '0.35rem',
                      border: '1px solid #cbd5e1',
                    }}
                  />
                  <button
                    type="button"
                    disabled={savingManualGrade}
                    onClick={() =>
                      handleSaveManualGrade(
                        timelineTarget.studentId,
                        timelineTarget.exerciseId,
                        timelineManualInput,
                        false
                      )
                    }
                    className="btn-secondary grading-action-btn"
                    style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }}
                  >
                    Fijar
                  </button>
                  {activeTimelineCell?.manualGrade !== null && activeTimelineCell?.manualGrade !== undefined && (
                    <button
                      type="button"
                      disabled={savingManualGrade}
                      onClick={async () => {
                        await handleSaveManualGrade(
                          timelineTarget.studentId,
                          timelineTarget.exerciseId,
                          null,
                          false
                        );
                        setTimelineManualInput(String(activeTimelineCell.autoGrade));
                      }}
                      className="btn-secondary grading-action-btn"
                      style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem' }}
                    >
                      Auto
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  aria-label="Cerrar historial"
                  onClick={closeTimelineDialog}
                  className="btn-table-action grading-action-btn"
                  style={{ padding: '0.28rem 0.45rem' }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Barra de navegación con flechas y filtro envíos/pruebas */}
            <div
              style={{
                padding: '0.65rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                backgroundColor: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                flexWrap: 'wrap',
              }}
            >
              {/* Filtro tipo de evento */}
              <div
                style={{
                  display: 'inline-flex',
                  backgroundColor: '#f1f5f9',
                  padding: '2px',
                  borderRadius: '0.4rem',
                  gap: '2px',
                }}
              >
                {(
                  [
                    { key: 'ALL', label: `Todos (${timelineData?.events.length ?? 0})` },
                    { key: 'SUBMISSION', label: `Envíos (${subEventsCount})` },
                    { key: 'PREVIEW', label: `Pruebas (${previewEventsCount})` },
                  ] as { key: TimelineFilter; label: string }[]
                ).map((tab) => {
                  const active = timelineFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => handleChangeTimelineFilter(tab.key)}
                      className="grading-action-btn"
                      style={{
                        padding: '0.25rem 0.6rem',
                        fontSize: '0.75rem',
                        fontWeight: active ? 700 : 500,
                        borderRadius: '0.3rem',
                        border: 'none',
                        cursor: 'pointer',
                        backgroundColor: active ? '#ffffff' : 'transparent',
                        color: active ? '#0f172a' : '#64748b',
                        boxShadow: active ? '0 1px 2px rgba(15,23,42,0.08)' : 'none',
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Controles Anterior / Siguiente + Fecha y Hora */}
              {filteredTimelineEvents.length > 0 && currentTimelineEvent && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    aria-label="Evento anterior"
                    disabled={safeTimelineIndex <= 0}
                    onClick={() => {
                      setShowWorkspaceFallback(false);
                      setTimelineIndex((i) => Math.max(0, i - 1));
                    }}
                    className="btn-secondary grading-action-btn"
                    style={{
                      padding: '0.3rem 0.55rem',
                      opacity: safeTimelineIndex <= 0 ? 0.4 : 1,
                      cursor: safeTimelineIndex <= 0 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </button>

                  <div style={{ textAlign: 'center', minWidth: 230 }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                      <span
                        className="badge"
                        style={{
                          backgroundColor: currentTimelineEvent.eventType === 'SUBMISSION' ? '#dbeafe' : '#f3e8ff',
                          color: currentTimelineEvent.eventType === 'SUBMISSION' ? '#1e40af' : '#6b21a8',
                          fontSize: '0.72rem',
                        }}
                      >
                        {currentTimelineEvent.eventType === 'SUBMISSION'
                          ? `Envío #${currentTimelineEvent.sequenceNumber ?? ''}`
                          : `Prueba #${currentTimelineEvent.sequenceNumber ?? ''}`}
                      </span>

                      {currentTimelineEvent.id === latestSubmissionEventId && (
                        <span className="badge badge-success" style={{ fontSize: '0.68rem', padding: '0.15rem 0.45rem' }}>
                          Último envío
                        </span>
                      )}

                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>
                        ({safeTimelineIndex + 1} / {filteredTimelineEvents.length})
                      </span>
                    </div>

                    <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#0f172a', marginTop: '0.15rem' }}>
                      <time dateTime={currentTimelineEvent.createdAt}>
                        {formatFullDateTime(currentTimelineEvent.createdAt)}
                      </time>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label="Evento siguiente"
                    disabled={safeTimelineIndex >= filteredTimelineEvents.length - 1}
                    onClick={() => {
                      setShowWorkspaceFallback(false);
                      setTimelineIndex((i) => Math.min(filteredTimelineEvents.length - 1, i + 1));
                    }}
                    className="btn-secondary grading-action-btn"
                    style={{
                      padding: '0.3rem 0.55rem',
                      opacity: safeTimelineIndex >= filteredTimelineEvents.length - 1 ? 0.4 : 1,
                      cursor: safeTimelineIndex >= filteredTimelineEvents.length - 1 ? 'not-allowed' : 'pointer',
                    }}
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
              )}

              {/* Recalificar este envío si es SUBMISSION */}
              <div>
                {currentTimelineEvent?.eventType === 'SUBMISSION' && (
                  <button
                    type="button"
                    disabled={reevaluatingBusy}
                    onClick={() => handleReevaluateSingleSubmission(currentTimelineEvent.id)}
                    className="btn-secondary grading-action-btn"
                    style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem', gap: '0.3rem' }}
                  >
                    <Zap size={13} aria-hidden="true" />
                    {reevaluatingBusy ? 'Encolando...' : 'Recalificar envío'}
                  </button>
                )}
              </div>
            </div>

            {/* Cuerpo scrollable del diálogo */}
            <div style={{ padding: '1rem 1.25rem', overflowY: 'auto', flex: 1, backgroundColor: '#ffffff' }}>
              {timelineLoading ? (
                <div style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
                  Cargando historial...
                </div>
              ) : !currentTimelineEvent ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                  <div>Sin registros en este filtro.</div>
                  {timelineData?.currentWorkspaceCode && (
                    <div style={{ marginTop: '1rem', textAlign: 'left' }}>
                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}>
                        Borrador guardado ({timelineData.currentWorkspaceLanguage || 'código'} ·{' '}
                        {formatFullDateTime(timelineData.currentWorkspaceUpdatedAt)})
                      </div>
                      <pre
                        style={{
                          backgroundColor: '#0f172a',
                          color: '#f8fafc',
                          padding: '0.875rem 1rem',
                          borderRadius: '0.5rem',
                          overflowX: 'auto',
                          fontSize: '0.8125rem',
                          fontFamily: 'monospace',
                          margin: 0,
                        }}
                      >
                        <code>{timelineData.currentWorkspaceCode}</code>
                      </pre>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {/* Resumen del evento actual */}
                  <div
                    style={{
                      padding: '0.75rem 1rem',
                      borderRadius: '0.5rem',
                      backgroundColor: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#0f172a' }}>
                        Estado: {currentTimelineEvent.evaluationStatus || currentTimelineEvent.submissionStatus || '—'}
                      </span>
                      <span className="badge badge-neutral" style={{ fontSize: '0.75rem' }}>
                        Tests: {currentTimelineEvent.testsPassed} / {currentTimelineEvent.totalTests}
                      </span>
                      {currentTimelineEvent.language && (
                        <span className="badge badge-info" style={{ fontSize: '0.72rem' }}>
                          {currentTimelineEvent.language}
                        </span>
                      )}
                    </div>

                    {currentTimelineEvent.autoGrade !== null && currentTimelineEvent.autoGrade !== undefined && (
                      <div style={{ fontSize: '0.85rem', fontWeight: 800, color: '#1e3a8a' }}>
                        Nota automática: {formatGrade(currentTimelineEvent.autoGrade)} / 10
                      </div>
                    )}
                  </div>

                  {/* Código fuente */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
                        Código fuente
                      </span>
                      {currentTimelineEvent.sourceCode && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(currentTimelineEvent.sourceCode || '');
                            setCopiedCode(true);
                            window.setTimeout(() => setCopiedCode(false), 1500);
                          }}
                          className="btn-secondary grading-action-btn"
                          style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem', gap: '0.25rem' }}
                        >
                          {copiedCode ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                          {copiedCode ? 'Copiado' : 'Copiar'}
                        </button>
                      )}
                    </div>

                    {currentTimelineEvent.sourceCode ? (
                      <pre
                        style={{
                          backgroundColor: '#0f172a',
                          color: '#f8fafc',
                          padding: '0.875rem 1rem',
                          borderRadius: '0.5rem',
                          overflowX: 'auto',
                          fontSize: '0.8125rem',
                          fontFamily: 'monospace',
                          lineHeight: 1.5,
                          margin: 0,
                          maxHeight: 340,
                        }}
                      >
                        <code>{currentTimelineEvent.sourceCode}</code>
                      </pre>
                    ) : (
                      <div
                        style={{
                          padding: '0.875rem 1rem',
                          borderRadius: '0.5rem',
                          border: '1px solid #e2e8f0',
                          backgroundColor: '#f8fafc',
                          color: '#64748b',
                          fontSize: '0.8125rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.75rem',
                          flexWrap: 'wrap',
                        }}
                      >
                        <span>Código no almacenado en esta prueba anterior.</span>
                        {timelineData?.currentWorkspaceCode && (
                          <button
                            type="button"
                            onClick={() => setShowWorkspaceFallback((v) => !v)}
                            className="btn-secondary grading-action-btn"
                            style={{ padding: '0.22rem 0.55rem', fontSize: '0.75rem' }}
                          >
                            {showWorkspaceFallback ? 'Ocultar borrador actual' : 'Ver borrador actual'}
                          </button>
                        )}
                      </div>
                    )}

                    {showWorkspaceFallback && timelineData?.currentWorkspaceCode && !currentTimelineEvent.sourceCode && (
                      <pre
                        style={{
                          marginTop: '0.5rem',
                          backgroundColor: '#0f172a',
                          color: '#f8fafc',
                          padding: '0.875rem 1rem',
                          borderRadius: '0.5rem',
                          overflowX: 'auto',
                          fontSize: '0.8125rem',
                          fontFamily: 'monospace',
                          lineHeight: 1.5,
                          maxHeight: 280,
                        }}
                      >
                        <code>{timelineData.currentWorkspaceCode}</code>
                      </pre>
                    )}
                  </div>

                  {/* Salida de compilación si existe */}
                  {(currentTimelineEvent.compileStdout || currentTimelineEvent.compileStderr) && (
                    <div>
                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.35rem' }}>
                        Compilador
                      </div>
                      {currentTimelineEvent.compileStdout && (
                        <pre
                          style={{
                            backgroundColor: '#1e293b',
                            color: '#cbd5e1',
                            padding: '0.6rem 0.75rem',
                            borderRadius: '0.375rem',
                            fontSize: '0.75rem',
                            overflowX: 'auto',
                            margin: '0 0 0.4rem 0',
                          }}
                        >
                          {currentTimelineEvent.compileStdout}
                        </pre>
                      )}
                      {currentTimelineEvent.compileStderr && (
                        <pre
                          style={{
                            backgroundColor: '#450a0a',
                            color: '#fca5a5',
                            padding: '0.6rem 0.75rem',
                            borderRadius: '0.375rem',
                            fontSize: '0.75rem',
                            overflowX: 'auto',
                            margin: 0,
                          }}
                        >
                          {currentTimelineEvent.compileStderr}
                        </pre>
                      )}
                    </div>
                  )}

                  {/* Casos de prueba ejecutados */}
                  {currentTimelineEvent.testResults && currentTimelineEvent.testResults.length > 0 && (
                    <div>
                      <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.4rem' }}>
                        Casos de prueba ({currentTimelineEvent.testResults.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                        {currentTimelineEvent.testResults.map((tr, idx) => {
                          const passed = tr.status === 'PASSED';
                          return (
                            <div
                              key={`${tr.testId}-${idx}`}
                              style={{
                                padding: '0.55rem 0.75rem',
                                borderRadius: '0.375rem',
                                border: '1px solid #e2e8f0',
                                backgroundColor: passed ? '#f8fafc' : '#fff1f2',
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                                  <span style={{ fontWeight: 700, fontSize: '0.78rem', color: '#0f172a' }}>
                                    {tr.testName || tr.testId}
                                  </span>
                                  <span
                                    className={`badge ${tr.isPublic ? 'badge-info' : 'badge-neutral'}`}
                                    style={{ fontSize: '0.66rem', padding: '0.1rem 0.4rem' }}
                                  >
                                    {tr.isPublic ? 'Público' : 'Privado'}
                                  </span>
                                  <span style={{ fontSize: '0.72rem', color: '#64748b' }}>{tr.durationMs}ms</span>
                                </div>
                                <span
                                  className={`badge ${passed ? 'badge-success' : 'badge-danger'}`}
                                  style={{ fontSize: '0.7rem' }}
                                >
                                  {tr.status}
                                </span>
                              </div>

                              {!passed && (tr.input || tr.expectedOutput || tr.actualOutput || tr.stderr) && (
                                <div
                                  style={{
                                    marginTop: '0.4rem',
                                    fontSize: '0.74rem',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '0.25rem',
                                  }}
                                >
                                  {tr.input && (
                                    <div>
                                      <span style={{ fontWeight: 600, color: '#475569' }}>Entrada: </span>
                                      <code style={{ background: '#f1f5f9', padding: '0.1rem 0.3rem', borderRadius: '0.2rem' }}>
                                        {tr.input}
                                      </code>
                                    </div>
                                  )}
                                  {tr.expectedOutput && (
                                    <div>
                                      <span style={{ fontWeight: 600, color: '#15803d' }}>Esperado: </span>
                                      <code style={{ background: '#f1f5f9', padding: '0.1rem 0.3rem', borderRadius: '0.2rem' }}>
                                        {tr.expectedOutput}
                                      </code>
                                    </div>
                                  )}
                                  {tr.actualOutput && (
                                    <div>
                                      <span style={{ fontWeight: 600, color: '#b91c1c' }}>Obtenido: </span>
                                      <code style={{ background: '#f1f5f9', padding: '0.1rem 0.3rem', borderRadius: '0.2rem' }}>
                                        {tr.actualOutput}
                                      </code>
                                    </div>
                                  )}
                                  {tr.stderr && (
                                    <div style={{ color: '#be123c', fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
                                      {tr.stderr}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
};
