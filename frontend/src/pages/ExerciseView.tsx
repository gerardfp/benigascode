import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useParams, useLocation, Link } from 'react-router-dom';
import { CheckCircle2, FileText, History, Clock, ChevronLeft, ChevronRight, ArrowLeft, Copy, Clipboard, Check, Code2, Terminal, Save, Lock, Bug } from 'lucide-react';
import { MarkdownView } from '../components/MarkdownView';
import { api } from '../services/api';
import { Exercise, PublicTest, PreviewRunResult, Submission, Evaluation, StudentProgress } from '../types';
import { CodeEditor } from '../components/CodeEditor';
import { TagBadge } from '../components/TagBadge';
import { detectLanguage } from '../utils/languageDetector';
import { DebugStepperModal } from '../components/DebugStepperModal';

const SaveWithCheck: React.FC<{ size?: number; className?: string }> = ({ size = 16, className = '' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={{ display: 'inline-block', verticalAlign: 'middle' }}
  >
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
    <polyline points="17 21 17 13 7 13 7 21" />
    <polyline points="7 3 7 8 15 8" />
    <circle cx="17" cy="17" r="5.5" fill="#ffffff" stroke="#16a34a" strokeWidth="1.5" />
    <polyline points="14.2 17 16.5 19.3 20 14.8" stroke="#16a34a" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);

type TestPanelPlacement = 'bottom-full' | 'bottom-left' | 'bottom-right' | 'middle-column' | 'right-column';

const PlacementIcon: React.FC<{ type: TestPanelPlacement }> = ({ type }) => {
  switch (type) {
    case 'bottom-full':
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="1" y="1" width="16" height="16" rx="2" stroke="#64748b" strokeWidth="1.2" />
          <line x1="1" y1="10" x2="17" y2="10" stroke="#64748b" strokeWidth="1" />
          <line x1="9" y1="1" x2="9" y2="10" stroke="#64748b" strokeWidth="1" />
          <rect x="2" y="11" width="14" height="5" rx="1" fill="#3b82f6" />
        </svg>
      );
    case 'bottom-left':
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="1" y="1" width="16" height="16" rx="2" stroke="#64748b" strokeWidth="1.2" />
          <line x1="9" y1="1" x2="9" y2="17" stroke="#64748b" strokeWidth="1" />
          <line x1="1" y1="9" x2="9" y2="9" stroke="#64748b" strokeWidth="1" />
          <rect x="2" y="10" width="6" height="6" rx="1" fill="#3b82f6" />
        </svg>
      );
    case 'bottom-right':
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="1" y="1" width="16" height="16" rx="2" stroke="#64748b" strokeWidth="1.2" />
          <line x1="9" y1="1" x2="9" y2="17" stroke="#64748b" strokeWidth="1" />
          <line x1="9" y1="9" x2="17" y2="9" stroke="#64748b" strokeWidth="1" />
          <rect x="10" y="10" width="6" height="6" rx="1" fill="#3b82f6" />
        </svg>
      );
    case 'middle-column':
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="1" y="1" width="16" height="16" rx="2" stroke="#64748b" strokeWidth="1.2" />
          <line x1="6" y1="1" x2="6" y2="17" stroke="#64748b" strokeWidth="1" />
          <line x1="12" y1="1" x2="12" y2="17" stroke="#64748b" strokeWidth="1" />
          <rect x="7" y="2" width="4" height="14" rx="1" fill="#3b82f6" />
        </svg>
      );
    case 'right-column':
      return (
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="1" y="1" width="16" height="16" rx="2" stroke="#64748b" strokeWidth="1.2" />
          <line x1="6" y1="1" x2="6" y2="17" stroke="#64748b" strokeWidth="1" />
          <line x1="12" y1="1" x2="12" y2="17" stroke="#64748b" strokeWidth="1" />
          <rect x="13" y="2" width="3" height="14" rx="1" fill="#3b82f6" />
        </svg>
      );
  }
};

const PLACEMENT_OPTIONS: { id: TestPanelPlacement; label: string }[] = [
  { id: 'bottom-full', label: 'Debajo ancho completo' },
  { id: 'bottom-left', label: 'Debajo del enunciado' },
  { id: 'bottom-right', label: 'Debajo del código' },
  { id: 'middle-column', label: 'Columna central' },
  { id: 'right-column', label: 'Columna derecha' },
];

const getTestStatusInfo = (status: string) => {
  switch (status) {
    case 'PASSED':
      return {
        label: 'Superado',
        color: '#16a34a',
        bgColor: '#f0fdf4',
        borderColor: '#bbf7d0',
        icon: '✓',
      };
    case 'FAILED':
      return {
        label: 'Fallido',
        color: '#dc2626',
        bgColor: '#fef2f2',
        borderColor: '#fecaca',
        icon: '✗',
      };
    case 'TIMEOUT':
    case 'TIME_LIMIT_EXCEEDED':
      return {
        label: 'Tiempo excedido',
        color: '#d97706',
        bgColor: '#fffbeb',
        borderColor: '#fde68a',
        icon: '⏱',
      };
    case 'RUNTIME_ERROR':
      return {
        label: 'Error en ejecución',
        color: '#7c3aed',
        bgColor: '#faf5ff',
        borderColor: '#e9d5ff',
        icon: '!',
      };
    case 'PENDING':
    default:
      return {
        label: 'Pendiente',
        color: '#64748b',
        bgColor: '#f8fafc',
        borderColor: '#e2e8f0',
        icon: '○',
      };
  }
};

export const ExerciseView: React.FC = () => {
  const { activityId, collectionId, exerciseId } = useParams<{
    activityId?: string;
    collectionId?: string;
    exerciseId: string;
  }>();
  const location = useLocation();
  const backTarget = (location.state as { from?: string } | null)?.from || '/';

  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [publicTests, setPublicTests] = useState<PublicTest[]>([]);
  const [code, setCode] = useState<string>('');
  const [selectedLang, setSelectedLang] = useState<string>('java');

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const autoSaveTimerRef = useRef<any>(null);

  // Estados de control de código guardado, probado y entregado
  const [lastSavedCode, setLastSavedCode] = useState<string | null>(null);
  const [lastTestedCode, setLastTestedCode] = useState<string | null>(null);
  const [lastSubmittedCode, setLastSubmittedCode] = useState<string | null>(null);
  const [studentProgress, setStudentProgress] = useState<StudentProgress | null>(null);

  const [previewResult, setPreviewResult] = useState<PreviewRunResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [submission, setSubmission] = useState<Submission | null>(null);
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [submissionsHistory, setSubmissionsHistory] = useState<Submission[]>([]);
  const [submitLoading, setSubmitLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Pestaña activa en el panel izquierdo: 'statement' (enunciado) o 'submissions' (entregas)
  const [leftTab, setLeftTab] = useState<'statement' | 'submissions'>('statement');
  const [collectionExercises, setCollectionExercises] = useState<Exercise[]>([]);

  // Cargar lista de ejercicios de la colección para navegación Anterior / Siguiente
  useEffect(() => {
    if (!collectionId) {
      setCollectionExercises([]);
      return;
    }
    api.getCollectionExercises(collectionId)
      .then((exercises) => {
        setCollectionExercises(exercises || []);
      })
      .catch((err) => {
        console.debug('No se pudieron cargar ejercicios de la colección', err);
        setCollectionExercises([]);
      });
  }, [collectionId]);

  // Ejercicios anterior y siguiente dentro de la colección
  const { prevExercise, nextExercise } = useMemo(() => {
    if (!collectionExercises || collectionExercises.length === 0 || !exerciseId) {
      return { prevExercise: null, nextExercise: null };
    }
    const idx = collectionExercises.findIndex(
      (e) => e.id === exerciseId || e.exerciseId === exerciseId || e.slug === exerciseId
    );
    if (idx === -1) {
      return { prevExercise: null, nextExercise: null };
    }
    return {
      prevExercise: idx > 0 ? collectionExercises[idx - 1] : null,
      nextExercise: idx < collectionExercises.length - 1 ? collectionExercises[idx + 1] : null,
    };
  }, [collectionExercises, exerciseId]);

  // Responsive layout & resizable splitter state (2 columns)
  const [leftPanelRatio, setLeftPanelRatio] = useState<number>(() => {
    const saved = localStorage.getItem('benigascode_exercise_split_ratio');
    if (saved) {
      const val = parseFloat(saved);
      if (!isNaN(val) && val >= 20 && val <= 80) return val;
    }
    return 44; // Default 44% left, 56% right
  });

  // Resizable splitter state for 3 columns: [col1%, col2%, col3%]
  const [threeColRatios, setThreeColRatios] = useState<[number, number, number]>(() => {
    const saved = localStorage.getItem('benigascode_exercise_3col_ratios');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (
          Array.isArray(parsed) &&
          parsed.length === 3 &&
          parsed.every((v) => typeof v === 'number' && !isNaN(v) && v >= 12 && v <= 76)
        ) {
          return [parsed[0], parsed[1], parsed[2]];
        }
      } catch {
        // Ignore parse error
      }
    }
    return [34, 30, 36];
  });
  const [draggingColSplitter, setDraggingColSplitter] = useState<null | 1 | 2>(null);

  // Vertical splitter state (TopSlot vs BottomSlot Test Results)
  const [rightTopPanelRatio, setRightTopPanelRatio] = useState<number>(() => {
    const saved = localStorage.getItem('benigascode_exercise_right_split_ratio');
    if (saved) {
      const val = parseFloat(saved);
      if (!isNaN(val) && val >= 15 && val <= 85) return val;
    }
    return 58; // Default 58% top, 42% bottom tests
  });
  const [isDraggingRightSplitter, setIsDraggingRightSplitter] = useState(false);
  const rightContainerRef = useRef<HTMLDivElement>(null);
  const [copiedFeedback, setCopiedFeedback] = useState(false);

  // Altura fija de la cabecera de cualquier panel cuando está colapsado (en px)
  const TEST_PANEL_HEADER_HEIGHT = 44;
  // En modos con división vertical (opciones 1, 2, 3), indica qué slot está colapsado ('none' | 'top' | 'bottom')
  const [collapsedVerticalSlot, setCollapsedVerticalSlot] = useState<'none' | 'top' | 'bottom'>('none');
  // En modos de 3 columnas (opciones 4, 5), indica si la columna de Test Result está colapsada
  const [isTestColumnCollapsed, setIsTestColumnCollapsed] = useState<boolean>(false);
  const [isSmallScreen, setIsSmallScreen] = useState(() => typeof window !== 'undefined' ? window.innerWidth < 992 : false);
  const splitContainerRef = useRef<HTMLDivElement>(null);

  const [testPanelPlacement, setTestPanelPlacement] = useState<TestPanelPlacement>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('benigascode_test_panel_placement');
      if (saved && ['bottom-full', 'bottom-left', 'bottom-right', 'middle-column', 'right-column'].includes(saved)) {
        return saved as TestPanelPlacement;
      }
    }
    return 'bottom-right';
  });
  const [isPlacementMenuOpen, setIsPlacementMenuOpen] = useState(false);
  const placementMenuRef = useRef<HTMLDivElement>(null);
  const [activeTestTab, setActiveTestTab] = useState<number>(0);
  const [isStepperOpen, setIsStepperOpen] = useState<boolean>(false);
  const [stepperTestIdx, setStepperTestIdx] = useState<number>(0);
  const isColumnMode = testPanelPlacement === 'middle-column' || testPanelPlacement === 'right-column';

  useEffect(() => {
    if (!isPlacementMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (placementMenuRef.current && !placementMenuRef.current.contains(e.target as Node)) {
        setIsPlacementMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isPlacementMenuOpen]);

  useEffect(() => {
    setActiveTestTab(0);
  }, [previewResult, evaluation]);

  // Detectar cambios en tamaño de ventana para modo responsive
  useEffect(() => {
    const handleWindowResize = () => {
      setIsSmallScreen(window.innerWidth < 992);
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, []);

  // Control del arrastre horizontal de las líneas divisorias de columnas (1 o 2)
  useEffect(() => {
    if (!draggingColSplitter) return;

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const updateHorizontalSplit = (clientX: number) => {
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((clientX - rect.left) / rect.width) * 100;

      if (!isColumnMode || isTestColumnCollapsed) {
        const clampedRatio = Math.min(80, Math.max(20, pct));
        setLeftPanelRatio(clampedRatio);
      } else {
        const MIN_COL = 15;
        setThreeColRatios((prev) => {
          if (draggingColSplitter === 1) {
            const total12 = 100 - prev[2];
            const newCol1 = Math.min(total12 - MIN_COL, Math.max(MIN_COL, pct));
            const newCol2 = total12 - newCol1;
            return [newCol1, newCol2, prev[2]];
          } else {
            const total23 = 100 - prev[0];
            const rawCol2 = pct - prev[0];
            const newCol2 = Math.min(total23 - MIN_COL, Math.max(MIN_COL, rawCol2));
            const newCol3 = total23 - newCol2;
            return [prev[0], newCol2, newCol3];
          }
        });
      }
    };

    const finishHorizontalSplit = () => {
      setDraggingColSplitter(null);
      if (!isColumnMode || isTestColumnCollapsed) {
        setLeftPanelRatio((currentRatio) => {
          try {
            localStorage.setItem('benigascode_exercise_split_ratio', currentRatio.toFixed(1));
          } catch {
            // Ignore localStorage errors
          }
          return currentRatio;
        });
      } else {
        setThreeColRatios((currentRatios) => {
          try {
            localStorage.setItem(
              'benigascode_exercise_3col_ratios',
              JSON.stringify(currentRatios.map((v) => Number(v.toFixed(1))))
            );
          } catch {
            // Ignore localStorage errors
          }
          return currentRatios;
        });
      }
    };

    const handleMouseMove = (e: MouseEvent) => updateHorizontalSplit(e.clientX);
    const handleMouseUp = () => finishHorizontalSplit();
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) updateHorizontalSplit(e.touches[0].clientX);
    };
    const handleTouchEnd = () => finishHorizontalSplit();

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('touchmove', handleTouchMove);
    window.addEventListener('touchend', handleTouchEnd);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [draggingColSplitter, isColumnMode, isTestColumnCollapsed]);

  // Control del arrastre vertical bidireccional (permite colapsar el slot superior o el inferior)
  useEffect(() => {
    if (!isDraggingRightSplitter) return;

    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const updateVerticalSplit = (clientY: number) => {
      if (!rightContainerRef.current) return;
      const rect = rightContainerRef.current.getBoundingClientRect();
      const totalHeight = rect.height;
      if (totalHeight <= 0) return;
      const cursorY = clientY - rect.top;

      const topCollapseThreshold = TEST_PANEL_HEADER_HEIGHT + 24;
      const bottomCollapseThreshold = totalHeight - 8 - TEST_PANEL_HEADER_HEIGHT - 24;

      if (cursorY <= topCollapseThreshold) {
        setCollapsedVerticalSlot('top');
      } else if (cursorY >= bottomCollapseThreshold) {
        setCollapsedVerticalSlot('bottom');
      } else {
        setCollapsedVerticalSlot('none');
        const minTopPx = Math.max(95, topCollapseThreshold + 4);
        const maxTopPx = Math.min(totalHeight - 95, bottomCollapseThreshold - 4);
        const clampedY = Math.min(maxTopPx, Math.max(minTopPx, cursorY));
        setRightTopPanelRatio((clampedY / totalHeight) * 100);
      }
    };

    const finishVerticalSplit = () => {
      setIsDraggingRightSplitter(false);
      setRightTopPanelRatio((currentRatio) => {
        try {
          localStorage.setItem('benigascode_exercise_right_split_ratio', currentRatio.toFixed(1));
        } catch {
          // Ignore localStorage errors
        }
        return currentRatio;
      });
    };

    const handleMouseMove = (e: MouseEvent) => updateVerticalSplit(e.clientY);
    const handleMouseUp = () => finishVerticalSplit();
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) updateVerticalSplit(e.touches[0].clientY);
    };
    const handleTouchEnd = () => finishVerticalSplit();

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('touchmove', handleTouchMove);
    window.addEventListener('touchend', handleTouchEnd);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isDraggingRightSplitter]);

  // Asegurar que el panel de tests esté visible al ejecutar Probar o Enviar
  const ensureTestPanelExpanded = useCallback(() => {
    if (isColumnMode) {
      setIsTestColumnCollapsed(false);
    } else if (collapsedVerticalSlot === 'bottom') {
      setCollapsedVerticalSlot('none');
    }
  }, [isColumnMode, collapsedVerticalSlot]);

  // Alternar colapso/expansión del slot superior (Problema y/o Código cuando tienen Test Result debajo)
  const toggleTopSlot = useCallback(() => {
    setCollapsedVerticalSlot((prev) => (prev === 'top' ? 'none' : 'top'));
  }, []);

  // Alternar colapso/expansión del panel de tests
  const toggleTestPanel = useCallback(() => {
    if (isColumnMode) {
      setIsTestColumnCollapsed((prev) => !prev);
    } else {
      setCollapsedVerticalSlot((prev) => (prev === 'bottom' ? 'none' : 'bottom'));
    }
  }, [isColumnMode]);

  // Copiar todo el código al portapapeles
  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 2000);
    } catch (err) {
      console.error('Error al copiar al portapapeles:', err);
    }
  };

  // Pegar del portapapeles borrando todo el contenido actual
  const handlePasteCode = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text !== undefined && text !== null) {
        setCode(text);
      }
    } catch (err) {
      console.error('Error al pegar desde el portapapeles:', err);
    }
  };

  // Cargar ejercicio, workspace del alumno, entregas previas y progreso
  useEffect(() => {
    if (!exerciseId) return;
    setLeftTab('statement');

    const loadExerciseData = async () => {
      try {
        const [ex, wsRes, subsRes, progRes] = await Promise.all([
          api.getExercise(exerciseId, collectionId),
          api.getWorkspace(exerciseId).catch(() => null),
          api.getExerciseSubmissions(exerciseId).catch(() => [] as Submission[]),
          api.getExerciseProgress(exerciseId).catch(() => null),
        ]);

        setExercise(ex);
        if (progRes) {
          setStudentProgress(progRes);
        }

        const defLang = (ex.defaultLanguage || 'java').toLowerCase();
        const hasCustomTemplates = ex.starterTemplates && Object.keys(ex.starterTemplates).length > 0;

        const isOldPhantomSkeleton = (codeText?: string) => {
          if (!codeText) return false;
          const trimmed = codeText.trim();
          return (
            trimmed === "import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        // Escribe tu solución aquí\n    }\n}".trim() ||
            trimmed === "// Escribe tu solución aquí\npublic class Main {\n    public static void main(String[] args) {\n        \n    }\n}".trim()
          );
        };

        const ws = wsRes;
        const subs = subsRes || [];
        setSubmissionsHistory(subs);

        const hasValidWs = ws && !ws.isStarter && ws.sourceCode && (!isOldPhantomSkeleton(ws.sourceCode) || hasCustomTemplates);
        const wsTime = hasValidWs && ws.updatedAt ? new Date(ws.updatedAt).getTime() : 0;
        const latestSub = subs.length > 0 ? subs[0] : null;
        const subTime = latestSub && latestSub.createdAt ? new Date(latestSub.createdAt).getTime() : 0;

        // Determinar si la acción más reciente fue una entrega o un guardado de borrador
        if (latestSub && subTime >= wsTime) {
          // Última acción fue una entrega oficial
          const subCode = latestSub.sourceCode || '';
          setCode(subCode);
          setLastSavedCode(subCode);
          setLastTestedCode(subCode);
          setLastSubmittedCode(subCode);
          if (latestSub.language) {
            setSelectedLang(latestSub.language.toLowerCase());
          } else {
            setSelectedLang(defLang);
          }
          setSubmission(latestSub);

          // Cargar evaluación de la entrega
          try {
            const evals = await api.getEvaluations(latestSub.id);
            if (evals && evals.length > 0) {
              setEvaluation(evals[0]);
            }
          } catch (e) {
            console.debug('Error recuperando evaluación previa', e);
          }
        } else if (hasValidWs && ws && ws.sourceCode) {
          // Última acción fue guardar borrador
          const wsCode = ws.sourceCode;
          setCode(wsCode);
          setLastSavedCode(wsCode);
          setLastTestedCode(null);
          setLastSubmittedCode(latestSub ? latestSub.sourceCode : null);
          if (ws.language) {
            setSelectedLang(ws.language.toLowerCase());
          } else {
            setSelectedLang(defLang);
          }
          // Si guardó el código, no debe aparecer ningún resultado de tests
          setEvaluation(null);
          setPreviewResult(null);
          setSubmission(null);
        } else {
          // Sin entregas ni borradores previos: inicializar con plantilla
          const initialCode = ex.starterTemplates?.[defLang] || ex.starterCode || '';
          setCode(initialCode);
          setLastSavedCode(initialCode);
          setLastTestedCode(null);
          setLastSubmittedCode(null);
          setSelectedLang(defLang);
          setEvaluation(null);
          setPreviewResult(null);
          setSubmission(null);
        }
      } catch (err: any) {
        setErrorMsg(err.message);
      }
    };

    loadExerciseData();

    // Obtener tests públicos
    api.getPublicTests(exerciseId)
      .then(setPublicTests)
      .catch(console.error);
  }, [exerciseId, collectionId]);

  // Detección automática del lenguaje según el código escrito y la selección
  const currentLang = useMemo(() => {
    return detectLanguage(code, selectedLang as 'java' | 'python');
  }, [code, selectedLang]);

  // Lista de plantillas disponibles en el ejercicio
  const availableTemplates = useMemo(() => {
    if (!exercise?.starterTemplates) return [];
    return Object.keys(exercise.starterTemplates);
  }, [exercise?.starterTemplates]);

  // Determinar si el código actual está intacto (es idéntico a alguna plantilla inicial o está vacío)
  const isUntouched = useMemo(() => {
    if (!code || !code.trim()) return true;
    if (exercise?.starterTemplates && Object.keys(exercise.starterTemplates).length > 0) {
      return Object.values(exercise.starterTemplates).some(
        (tpl) => (tpl || '').trim() === code.trim()
      );
    }
    if (exercise?.starterCode) {
      return exercise.starterCode.trim() === code.trim();
    }
    return false;
  }, [code, exercise?.starterTemplates, exercise?.starterCode]);

  // Cambio de lenguaje mediante las pestañas de plantilla
  const handleSelectLanguage = (lang: string) => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }
    const normalized = lang.toLowerCase();
    setSelectedLang(normalized);
    const newCode = exercise?.starterTemplates?.[normalized] || exercise?.starterTemplates?.[lang] || '';
    setCode(newCode);
    setLastSavedCode(newCode);
    setSaveStatus('saved');
    setLastTestedCode(null);
    setLastSubmittedCode(null);
    setPreviewResult(null);
    setSubmission(null);
    setEvaluation(null);
    if (collectionId) {
      api.setCollectionPreference(collectionId, normalized).catch(console.error);
    }
    if (exerciseId) {
      api.saveWorkspace(exerciseId, newCode, normalized).catch(console.error);
    }
  };

  // Restablecer plantilla
  const handleResetTemplate = () => {
    const targetTemplate = exercise?.starterTemplates?.[selectedLang] || exercise?.starterCode;
    if (targetTemplate !== undefined && targetTemplate !== null) {
      if (window.confirm('¿Deseas restablecer el código a la plantilla inicial? Se descartarán las modificaciones actuales.')) {
        if (autoSaveTimerRef.current) {
          clearTimeout(autoSaveTimerRef.current);
        }
        setCode(targetTemplate);
        setLastSavedCode(targetTemplate);
        setSaveStatus('saved');
        setLastTestedCode(null);
        setLastSubmittedCode(null);
        setPreviewResult(null);
        setSubmission(null);
        setEvaluation(null);
        api.saveWorkspace(exerciseId!, targetTemplate, selectedLang)
          .catch(console.error);
      }
    }
  };

  // Cálculo del porcentaje y estado para el checkmark junto al título (coherente con CollectionDetailView)
  const scorePct = useMemo(() => {
    if (studentProgress && studentProgress.bestScore !== undefined && studentProgress.bestScore !== null) {
      return Math.round(studentProgress.bestScore);
    }
    if (evaluation && evaluation.score !== undefined && evaluation.score !== null) {
      return Math.round(evaluation.score);
    }
    return 0;
  }, [studentProgress, evaluation]);

  const isResolved = useMemo(() => {
    if (studentProgress && (studentProgress.status === 'PASSED' || studentProgress.status === 'MASTERED' || (studentProgress.bestScore !== undefined && studentProgress.bestScore >= 100))) {
      return true;
    }
    if (evaluation && (evaluation.status === 'CORRECT' || (evaluation.score !== undefined && evaluation.score >= 100))) {
      return true;
    }
    return false;
  }, [studentProgress, evaluation]);

  const isAttempted = useMemo(() => {
    if (isResolved) return false;
    if (studentProgress && (studentProgress.totalSubmissions > 0 || studentProgress.status === 'ATTEMPTED' || (studentProgress.bestScore !== undefined && studentProgress.bestScore > 0))) {
      return true;
    }
    if (submissionsHistory && submissionsHistory.length > 0) {
      return true;
    }
    return false;
  }, [isResolved, studentProgress, submissionsHistory]);

  const getScoreColorConfig = (pct: number) => {
    if (pct >= 100) return { bg: '#ecfdf5', border: '#a7f3d0', iconColor: '#059669' };
    if (pct >= 75) return { bg: '#f0fdf4', border: '#bbf7d0', iconColor: '#15803d' };
    if (pct >= 50) return { bg: '#fefce8', border: '#fde047', iconColor: '#ca8a04' };
    if (pct >= 25) return { bg: '#fff7ed', border: '#fdba74', iconColor: '#ea580c' };
    return { bg: '#fef2f2', border: '#fecaca', iconColor: '#dc2626' };
  };

  // Control de habilitación de botones
  const isBusy = submitLoading || previewLoading || saveStatus === 'saving';
  const hasCode = Boolean(code && code.trim().length > 0);
  const isDraftSaved = !exercise || lastSavedCode === null || code === lastSavedCode;
  const isModifiedSinceTest = hasCode && code !== lastTestedCode && code !== lastSubmittedCode;
  const isModifiedSinceSubmit = hasCode && code !== lastSubmittedCode;

  const canSave = !isDraftSaved && !isBusy;
  const canPreview = isModifiedSinceTest && !isBusy;
  const canSubmit = isModifiedSinceSubmit && !isBusy;

  // Guardar borrador en el workspace
  const handleSaveWorkspace = useCallback(async () => {
    if (!exerciseId || !code || isDraftSaved || isBusy) return;
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }
    setSaveStatus('saving');
    try {
      await api.saveWorkspace(exerciseId, code, currentLang);
      setSaveStatus('saved');
      setLastSavedCode(code);
    } catch {
      setSaveStatus('error');
    }
  }, [exerciseId, code, currentLang, isDraftSaved, isBusy]);

  // Auto-save workspace draft effect with 1500ms debounce
  useEffect(() => {
    if (!exerciseId || !exercise || lastSavedCode === null || isBusy) {
      return;
    }

    if (code === lastSavedCode) {
      return;
    }

    if (saveStatus !== 'idle') {
      setSaveStatus('idle');
    }

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = setTimeout(async () => {
      try {
        setSaveStatus('saving');
        await api.saveWorkspace(exerciseId, code, currentLang);
        setSaveStatus('saved');
        setLastSavedCode(code);
      } catch (err) {
        console.error('Error auto-saving workspace draft:', err);
        setSaveStatus('error');
      }
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [code, exerciseId, exercise, lastSavedCode, currentLang, isBusy]);

  // Atajo de teclado Ctrl+S / Cmd+S para guardar borrador
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveWorkspace();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleSaveWorkspace]);

  // Enunciado del ejercicio procesado sin título duplicado si ya aparece como primer encabezado #
  const cleanStatementText = useMemo(() => {
    if (!exercise?.statement) return '';

    let statementText = exercise.statement;
    if (statementText.startsWith('# ')) {
      const firstLineEnd = statementText.indexOf('\n');
      const firstLine = firstLineEnd !== -1 ? statementText.slice(2, firstLineEnd).trim() : statementText.slice(2).trim();
      if (firstLine.toLowerCase() === (exercise.title || '').trim().toLowerCase()) {
        statementText = firstLineEnd !== -1 ? statementText.slice(firstLineEnd + 1).trim() : '';
      }
    }

    return statementText;
  }, [exercise?.statement, exercise?.title]);

  // Resumen y estado para la barra superior del panel de Tests
  const testSummary = useMemo(() => {
    if (previewLoading) {
      return {
        counterText: 'Ejecutando...',
        statusText: 'EJECUTANDO...',
        badgeClass: 'badge-info',
      };
    }
    if (submitLoading) {
      return {
        counterText: 'Evaluando...',
        statusText: 'EVALUANDO...',
        badgeClass: 'badge-info',
      };
    }
    if (previewResult) {
      if (!previewResult.compileSuccess) {
        return {
          counterText: `0 / ${previewResult.testResults?.length || publicTests.length || 0} superados`,
          statusText: 'COMPILATION_ERROR',
          badgeClass: 'badge-danger',
        };
      }
      const total = previewResult.testResults.length;
      const passed = previewResult.testResults.filter((t) => t.passed).length;
      if (passed === total && total > 0) {
        return {
          counterText: `${passed} / ${total} superados`,
          statusText: 'CORRECTA',
          badgeClass: 'badge-success',
        };
      }
      const hasRuntimeErr = previewResult.testResults.some((t) => t.status === 'RUNTIME_ERROR');
      const hasTle = previewResult.testResults.some((t) => t.status === 'TIMEOUT');
      let statusText: string = 'INCORRECTA';
      if (hasRuntimeErr) statusText = 'RUNTIME_ERROR';
      else if (hasTle) statusText = 'TIME_LIMIT_EXCEEDED';
      return {
        counterText: `${passed} / ${total} superados`,
        statusText,
        badgeClass: 'badge-danger',
      };
    }
    if (evaluation) {
      if (evaluation.status === 'COMPILE_ERROR') {
        return {
          counterText: `0 / ${evaluation.totalTests || 0} superados`,
          statusText: 'COMPILATION_ERROR',
          badgeClass: 'badge-danger',
        };
      }
      const total = evaluation.totalTests || 0;
      const passed = evaluation.passedTests || 0;
      let statusText: string = evaluation.status;
      let badgeClass = 'badge-danger';
      if (evaluation.status === 'CORRECT') {
        statusText = 'CORRECTA';
        badgeClass = 'badge-success';
      } else if (evaluation.status === 'INCORRECT') {
        statusText = 'INCORRECTA';
        badgeClass = 'badge-warning';
      } else if (evaluation.status === 'RUNTIME_ERROR') {
        statusText = 'RUNTIME_ERROR';
        badgeClass = 'badge-danger';
      } else if (evaluation.status === 'TIMEOUT') {
        statusText = 'TIME_LIMIT_EXCEEDED';
        badgeClass = 'badge-danger';
      }
      return {
        counterText: `${passed} / ${total} superados`,
        statusText,
        badgeClass,
      };
    }
    return {
      counterText: publicTests.length > 0 ? `0 / ${publicTests.length} superados` : 'Sin ejecuciones aún',
      statusText: 'PENDIENTE',
      badgeClass: 'badge-neutral',
    };
  }, [previewLoading, submitLoading, previewResult, evaluation, publicTests.length]);

  const getTestDisplayName = useCallback((testId: string, testName?: string, index?: number): string => {
    if (testName && !testName.startsWith('pub-') && !testName.startsWith('priv-')) {
      return testName;
    }
    const matchById = publicTests.find(p => p.id === testId);
    if (matchById && matchById.name && !matchById.name.startsWith('pub-')) {
      return matchById.name;
    }
    if (testId && testId.startsWith('pub-')) {
      const parsedNum = parseInt(testId.replace('pub-', ''), 10);
      if (!isNaN(parsedNum)) {
        if (publicTests[parsedNum] && publicTests[parsedNum].name && !publicTests[parsedNum].name.startsWith('pub-')) {
          return publicTests[parsedNum].name;
        }
        return `Test Público #${parsedNum + 1}`;
      }
    }
    if (index !== undefined) {
      if (publicTests[index] && publicTests[index].name && !publicTests[index].name.startsWith('pub-')) {
        return publicTests[index].name;
      }
      return `Test Público #${index + 1}`;
    }
    return testName || testId;
  }, [publicTests]);

  const displayTests = useMemo(() => {
    if (previewResult) {
      if (!previewResult.compileSuccess) return [];
      if (previewResult.testResults && previewResult.testResults.length > 0) {
        return previewResult.testResults.map((tr, idx) => {
          const pubTest = publicTests.find((p) => p.id === tr.testId) || publicTests[idx];
          return {
            id: tr.testId || `pub-${idx}`,
            name: getTestDisplayName(tr.testId, tr.testName, idx),
            status: (tr.passed ? 'PASSED' : (tr.status || 'FAILED')) as 'PASSED' | 'FAILED' | 'TIMEOUT' | 'RUNTIME_ERROR' | 'PENDING',
            durationMs: tr.durationMs,
            input: pubTest?.input,
            expectedOutput: tr.expectedOutput || pubTest?.expectedOutput,
            actualOutput: tr.stdout,
            stderr: tr.stderr,
            isPublic: true,
          };
        });
      }
    }
    if (evaluation) {
      if (evaluation.status === 'COMPILE_ERROR') return [];
      if (evaluation.testResults && evaluation.testResults.length > 0) {
        return evaluation.testResults.map((tr, idx) => {
          const pubTest = tr.isPublic ? (publicTests.find((p) => p.id === tr.testId) || publicTests[idx]) : undefined;
          return {
            id: tr.testId || tr.id || `eval-${idx}`,
            name: tr.testName || getTestDisplayName(tr.testId, undefined, idx),
            status: (tr.status || 'FAILED') as 'PASSED' | 'FAILED' | 'TIMEOUT' | 'RUNTIME_ERROR' | 'PENDING',
            durationMs: tr.durationMs,
            input: pubTest?.input,
            expectedOutput: tr.expectedOutput || pubTest?.expectedOutput,
            actualOutput: tr.actualOutput || tr.stdout,
            stderr: tr.stderr,
            isPublic: tr.isPublic,
          };
        });
      }
    }
    if (publicTests && publicTests.length > 0) {
      return publicTests.map((pt, idx) => ({
        id: pt.id || `pub-${idx}`,
        name: pt.name || `Test Público #${idx + 1}`,
        status: 'PENDING' as const,
        durationMs: undefined,
        input: pt.input,
        expectedOutput: pt.expectedOutput,
        actualOutput: undefined,
        stderr: undefined,
        isPublic: true,
      }));
    }
    return [];
  }, [previewResult, evaluation, publicTests, getTestDisplayName]);

  // Ejecución real de pruebas preliminares públicas
  const handlePreviewRun = async () => {
    if (!exerciseId || !canPreview) return;
    ensureTestPanelExpanded();
    setPreviewLoading(true);
    setPreviewResult(null);
    setSubmission(null);
    setEvaluation(null);
    setErrorMsg(null);

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    // Auto-guardar borrador al probar
    api.saveWorkspace(exerciseId, code, currentLang)
      .then(() => {
        setLastSavedCode(code);
        setSaveStatus('saved');
      })
      .catch(console.error);

    try {
      const res = await api.previewRun(exerciseId, code, currentLang);
      setPreviewResult(res);
      setLastTestedCode(code);
      setLastSavedCode(code);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error al ejecutar pruebas públicas');
    } finally {
      setPreviewLoading(false);
    }
  };

  // Sondeo adaptativo de la cola hasta que el worker daemon finalice la evaluación
  const pollEvaluation = async (submissionId: string) => {
    const maxAttempts = 45;
    for (let i = 0; i < maxAttempts; i++) {
      const delayMs = i < 6 ? 600 : i < 20 ? 1000 : 1500;
      await new Promise((r) => setTimeout(r, delayMs));
      try {
        const evals = await api.getEvaluations(submissionId);
        if (evals && evals.length > 0) {
          setEvaluation(evals[0]);
          setSubmitLoading(false);
          // Actualizar lista histórica y progreso del ejercicio
          if (exerciseId) {
            api.getExerciseSubmissions(exerciseId).then(setSubmissionsHistory).catch(console.error);
            api.getExerciseProgress(exerciseId).then(setStudentProgress).catch(console.error);
          }
          return;
        }
      } catch {
        // Seguir sondeando
      }
    }
    setSubmitLoading(false);
  };

  // Entrega oficial (consume intento si es actividad de curso)
  const handleSubmit = async () => {
    if (!exerciseId || !canSubmit) return;
    const isActivity = Boolean(activityId && activityId !== 'practice');
    const langLabel = currentLang === 'python' ? 'Python 3' : 'Java 26';
    const confirmMsg = isActivity
      ? `¿Estás seguro de realizar la entrega oficial en ${langLabel}? Esto consumirá un intento formal de la actividad.`
      : `¿Deseas enviar tu solución en ${langLabel} para evaluación oficial?`;

    if (!window.confirm(confirmMsg)) {
      return;
    }

    ensureTestPanelExpanded();
    setSubmitLoading(true);
    setSubmission(null);
    setEvaluation(null);
    setPreviewResult(null);
    setPreviewLoading(false);
    setErrorMsg(null);

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    // Auto-guardar borrador al entregar
    api.saveWorkspace(exerciseId, code, currentLang)
      .then(() => {
        setLastSavedCode(code);
        setSaveStatus('saved');
      })
      .catch(console.error);

    try {
      const sub = isActivity
        ? await api.submitSolution(activityId!, exerciseId, code, currentLang)
        : await api.submitPracticeSolution(exerciseId, code, currentLang, { collectionId });

      setSubmission(sub);
      setLastSubmittedCode(code);
      setLastTestedCode(code);
      setLastSavedCode(code);
      pollEvaluation(sub.id);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error al enviar la solución');
      setSubmitLoading(false);
    }
  };

  // Seleccionar una entrega anterior del historial para inspeccionar su evaluación y código
  const handleSelectHistorySubmission = async (histSub: Submission) => {
    setPreviewResult(null);
    setPreviewLoading(false);
    setSubmitLoading(false);
    setErrorMsg(null);
    setEvaluation(null);
    setSubmission(histSub);

    const subCode = histSub.sourceCode || '';
    setCode(subCode);
    setLastSavedCode(subCode);
    setLastTestedCode(subCode);
    setLastSubmittedCode(subCode);

    if (histSub.language) {
      setSelectedLang(histSub.language.toLowerCase());
    }

    try {
      const evals = await api.getEvaluations(histSub.id);
      if (evals && evals.length > 0) {
        setEvaluation(evals[0]);
      } else {
        setEvaluation(null);
      }
    } catch (e) {
      console.error('Error recuperando evaluación previa', e);
    }
  };

  if (!exercise) {
    return (
      <div className="app-container">
        {errorMsg ? (
          <div role="alert" className="card" style={{ textAlign: 'center', padding: '2rem', maxWidth: 480, margin: '0 auto' }}>
            <p style={{ color: '#b91c1c', fontWeight: 600, margin: '0 0 1.25rem' }}>{errorMsg}</p>
            <Link to={backTarget} className="btn-primary" style={{ textDecoration: 'none' }}>
              Volver
            </Link>
          </div>
        ) : (
          <p>Cargando ejercicio...</p>
        )}
      </div>
    );
  }

  const canCollapseStatement = !isSmallScreen && (testPanelPlacement === 'bottom-full' || testPanelPlacement === 'bottom-left');
  const isStatementCollapsed = canCollapseStatement && collapsedVerticalSlot === 'top';

  const canCollapseEditor = !isSmallScreen && (testPanelPlacement === 'bottom-full' || testPanelPlacement === 'bottom-right');
  const isEditorCollapsed = canCollapseEditor && collapsedVerticalSlot === 'top';

  const renderStatementPanel = (customStyle?: React.CSSProperties) => (
    <div
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: isSmallScreen ? 'auto' : '100%',
        boxSizing: 'border-box',
        padding: isStatementCollapsed ? '0.375rem 1rem' : '0.75rem 1rem',
        overflow: 'hidden',
        ...customStyle,
      }}
    >
      {/* Barra superior de título, navegación y selector de vista */}
      <div
        onClick={canCollapseStatement ? toggleTopSlot : undefined}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: isStatementCollapsed ? 'nowrap' : 'wrap',
          gap: '0.5rem',
          borderBottom: isStatementCollapsed ? 'none' : '1px solid #e2e8f0',
          paddingBottom: isStatementCollapsed ? 0 : '0.45rem',
          marginBottom: isStatementCollapsed ? 0 : '0.6rem',
          height: isStatementCollapsed ? '100%' : 'auto',
          flexShrink: 0,
          cursor: canCollapseStatement ? 'pointer' : 'default',
          userSelect: 'none',
        }}
        title={
          canCollapseStatement
            ? isStatementCollapsed
              ? 'Expandir panel'
              : 'Colapsar panel'
            : undefined
        }
      >
        {/* Sección Izquierda: Título Problema + Navegación (Volver, Anterior, Siguiente) */}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, fontSize: '0.875rem', color: '#1e293b' }}>
            <FileText size={16} style={{ color: '#2563eb' }} />
            <span>Problema</span>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}
          >
            {collectionId ? (
              <Link
                to={`/collections/${collectionId}`}
                className="btn-secondary"
                style={{
                  textDecoration: 'none',
                  fontSize: '0.75rem',
                  padding: '0.3rem 0.5rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#475569',
                  borderRadius: '0.375rem',
                }}
                title="Volver a la Colección"
              >
                <ArrowLeft size={16} />
              </Link>
            ) : activityId ? (
              <Link
                to={`/activity/${activityId}`}
                className="btn-secondary"
                style={{
                  textDecoration: 'none',
                  fontSize: '0.75rem',
                  padding: '0.3rem 0.5rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#475569',
                  borderRadius: '0.375rem',
                }}
                title="Volver a la Actividad"
              >
                <ArrowLeft size={16} />
              </Link>
            ) : (
              <Link
                to={backTarget}
                className="btn-secondary"
                style={{
                  textDecoration: 'none',
                  fontSize: '0.75rem',
                  padding: '0.3rem 0.5rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#475569',
                  borderRadius: '0.375rem',
                }}
                title="Volver"
                aria-label="Volver"
              >
                <ArrowLeft size={16} aria-hidden="true" />
              </Link>
            )}

            {collectionId && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  border: '1px solid #cbd5e1',
                  borderRadius: '0.375rem',
                  overflow: 'hidden',
                  backgroundColor: '#f8fafc',
                }}
              >
                {prevExercise ? (
                  <Link
                    to={`/collections/${collectionId}/exercise/${prevExercise.id}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0.3rem 0.5rem',
                      color: '#334155',
                      textDecoration: 'none',
                      borderRight: '1px solid #cbd5e1',
                    }}
                    title={`Anterior: ${prevExercise.title}`}
                  >
                    <ChevronLeft size={16} />
                  </Link>
                ) : (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0.3rem 0.5rem',
                      color: '#94a3b8',
                      borderRight: '1px solid #cbd5e1',
                      cursor: 'not-allowed',
                      opacity: 0.6,
                    }}
                    title="No hay ejercicio anterior"
                  >
                    <ChevronLeft size={16} />
                  </span>
                )}

                {nextExercise ? (
                  <Link
                    to={`/collections/${collectionId}/exercise/${nextExercise.id}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0.3rem 0.5rem',
                      color: '#334155',
                      textDecoration: 'none',
                    }}
                    title={`Siguiente: ${nextExercise.title}`}
                  >
                    <ChevronRight size={16} />
                  </Link>
                ) : (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0.3rem 0.5rem',
                      color: '#94a3b8',
                      cursor: 'not-allowed',
                      opacity: 0.6,
                    }}
                    title="No hay siguiente ejercicio"
                  >
                    <ChevronRight size={16} />
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Sección Derecha: Selector de contenido (Enunciado / Entregas) */}
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            padding: '0.15rem',
            backgroundColor: '#f1f5f9',
            borderRadius: '0.375rem',
            border: '1px solid #e2e8f0',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setLeftTab('statement');
              if (isStatementCollapsed) setCollapsedVerticalSlot('none');
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.2rem 0.6rem',
              borderRadius: '0.25rem',
              border: 'none',
              backgroundColor: leftTab === 'statement' ? '#ffffff' : 'transparent',
              color: leftTab === 'statement' ? '#1e293b' : '#64748b',
              fontWeight: leftTab === 'statement' ? 700 : 500,
              fontSize: '0.75rem',
              cursor: 'pointer',
              boxShadow: leftTab === 'statement' ? '0 1px 2px rgba(0, 0, 0, 0.08)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <FileText size={14} style={{ color: leftTab === 'statement' ? '#2563eb' : '#64748b' }} />
            <span>Enunciado</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setLeftTab('submissions');
              if (isStatementCollapsed) setCollapsedVerticalSlot('none');
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.2rem 0.6rem',
              borderRadius: '0.25rem',
              border: 'none',
              backgroundColor: leftTab === 'submissions' ? '#ffffff' : 'transparent',
              color: leftTab === 'submissions' ? '#1e293b' : '#64748b',
              fontWeight: leftTab === 'submissions' ? 700 : 500,
              fontSize: '0.75rem',
              cursor: 'pointer',
              boxShadow: leftTab === 'submissions' ? '0 1px 2px rgba(0, 0, 0, 0.08)' : 'none',
              transition: 'all 0.15s ease',
            }}
          >
            <History size={14} style={{ color: leftTab === 'submissions' ? '#2563eb' : '#64748b' }} />
            <span>Entregas</span>
            {submissionsHistory.length > 0 && (
              <span
                style={{
                  marginLeft: '0.15rem',
                  backgroundColor: leftTab === 'submissions' ? '#dbeafe' : '#e2e8f0',
                  color: leftTab === 'submissions' ? '#1e40af' : '#475569',
                  fontSize: '0.65rem',
                  padding: '0.02rem 0.35rem',
                  borderRadius: '9999px',
                  fontWeight: 700,
                }}
              >
                {submissionsHistory.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Contenedor scrolleable del contenido (la cabecera superior permanece fija) */}
      {!isStatementCollapsed && (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: isSmallScreen ? 'visible' : 'auto',
          }}
        >
          {leftTab === 'statement' ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0 }}>{exercise.title}</h1>
                {isResolved ? (
                  <div
                    title="Ejercicio resuelto con éxito (100% de tests superados)"
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: '50%',
                      backgroundColor: '#dcfce7',
                      border: '1.5px solid #86efac',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#15803d',
                      flexShrink: 0,
                    }}
                  >
                    <CheckCircle2 size={18} />
                  </div>
                ) : isAttempted ? (
                  <div
                    title={`Intentado (${scorePct}% superado)`}
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: '50%',
                      backgroundColor: getScoreColorConfig(scorePct).bg,
                      border: `1.5px solid ${getScoreColorConfig(scorePct).border}`,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: getScoreColorConfig(scorePct).iconColor,
                      flexShrink: 0,
                    }}
                  >
                    <CheckCircle2 size={18} />
                  </div>
                ) : null}
              </div>

              {/* Metadatos: Dificultad y Etiquetas */}
              {((exercise.difficulty !== undefined && exercise.difficulty !== null) || (exercise.tags && exercise.tags.length > 0)) && (
                <div style={{ display: 'flex', gap: '0.35rem', marginBottom: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {exercise.difficulty !== undefined && exercise.difficulty !== null && (
                    <span
                      style={{
                        fontSize: '0.75rem',
                        backgroundColor: '#eff6ff',
                        color: '#1d4ed8',
                        border: '1px solid #bfdbfe',
                        borderRadius: '0.25rem',
                        padding: '0.2rem 0.5rem',
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                      }}
                    >
                      🎯 Dificultad: {exercise.difficulty} / 10
                    </span>
                  )}
                  {exercise.tags && exercise.tags.map((tag) => {
                    if (tag.includes(':')) {
                      const [cat, ...val] = tag.split(':');
                      return <TagBadge key={tag} category={cat} value={val.join(':')} />;
                    }
                    return <TagBadge key={tag} value={tag} />;
                  })}
                </div>
              )}

              <MarkdownView
                className="markdown-statement"
                content={cleanStatementText}
                exerciseId={exercise.id}
              />

              {/* Tests públicos informativos dentro de la misma tarjeta con su <h2> */}
              {publicTests.length > 0 && (
                <div style={{ marginTop: '2rem', borderTop: '1px solid #e2e8f0', paddingTop: '1.25rem' }}>
                  <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '0 0 1rem', color: '#0f172a' }}>
                    Tests públicos
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    {publicTests.map((t, idx) => (
                      <div key={t.id || idx} style={{ borderTop: idx > 0 ? '1px solid #f1f5f9' : 'none', paddingTop: idx > 0 ? '1.25rem' : 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.9375rem', color: '#14532d', marginBottom: '0.5rem' }}>
                          {getTestDisplayName(t.id, t.name, idx)}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          <div>
                            <span style={{ color: '#64748b', fontSize: '0.8125rem', fontWeight: 500 }}>Entrada:</span>
                            <pre style={{ margin: '0.25rem 0 0', padding: '0.5rem 0.75rem', background: '#f1f5f9', borderRadius: '0.375rem', border: '1px solid #e2e8f0', fontSize: '0.8125rem', whiteSpace: 'pre-wrap' }}>{t.input || <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>&lt;vacío&gt;</span>}</pre>
                          </div>
                          <div>
                            <span style={{ color: '#64748b', fontSize: '0.8125rem', fontWeight: 500 }}>Salida esperada:</span>
                            <pre style={{ margin: '0.25rem 0 0', padding: '0.5rem 0.75rem', background: '#f1f5f9', borderRadius: '0.375rem', border: '1px solid #e2e8f0', fontSize: '0.8125rem', whiteSpace: 'pre-wrap' }}>{t.expectedOutput || <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>&lt;vacío&gt;</span>}</pre>
                          </div>
                        </div>
                        {t.explanation && (
                          <div style={{ marginTop: '0.5rem', color: '#475569', fontSize: '0.8125rem' }}>
                            <span style={{ fontWeight: 500, color: '#334155' }}>Explicación: </span>
                            <MarkdownView
                              className="markdown-statement"
                              style={{ marginTop: '0.25rem' }}
                              content={t.explanation}
                              exerciseId={exercise?.id}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Lista de Envíos / Historial dentro de la misma tarjeta */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.75rem' }}>
                <div>
                  <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: '#0f172a' }}>
                    {exercise.title}
                  </h2>
                  <p style={{ margin: '0.25rem 0 0', fontSize: '0.8125rem', color: '#64748b' }}>
                    {submissionsHistory.length === 1
                      ? '1 entrega registrada'
                      : `${submissionsHistory.length} entregas registradas (más reciente primero)`}
                  </p>
                </div>
                {isResolved ? (
                  <div
                    title="Ejercicio resuelto con éxito (100% de tests superados)"
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: '50%',
                      backgroundColor: '#dcfce7',
                      border: '1.5px solid #86efac',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#15803d',
                      flexShrink: 0,
                    }}
                  >
                    <CheckCircle2 size={18} />
                  </div>
                ) : isAttempted ? (
                  <div
                    title={`Intentado (${scorePct}% superado)`}
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: '50%',
                      backgroundColor: getScoreColorConfig(scorePct).bg,
                      border: `1.5px solid ${getScoreColorConfig(scorePct).border}`,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: getScoreColorConfig(scorePct).iconColor,
                      flexShrink: 0,
                    }}
                  >
                    <CheckCircle2 size={18} />
                  </div>
                ) : null}
              </div>

              {submissionsHistory.length === 0 ? (
                <div
                  style={{
                    padding: '2.5rem 1.5rem',
                    textAlign: 'center',
                    backgroundColor: '#f8fafc',
                    border: '1px dashed #cbd5e1',
                    borderRadius: '0.5rem',
                    color: '#64748b',
                  }}
                >
                  <History size={36} style={{ margin: '0 auto 0.75rem', color: '#94a3b8', strokeWidth: 1.5 }} />
                  <p style={{ fontWeight: 600, fontSize: '0.9375rem', color: '#334155', margin: '0 0 0.35rem' }}>
                    Sin entregas todavía
                  </p>
                  <p style={{ fontSize: '0.8125rem', margin: '0 0 1rem', maxWidth: 360, marginLeft: 'auto', marginRight: 'auto' }}>
                    Aún no has enviado ninguna solución oficial para este ejercicio. Cuando realices una entrega, aparecerá aquí en tu historial.
                  </p>
                  <button
                    type="button"
                    onClick={() => setLeftTab('statement')}
                    className="btn-secondary"
                    style={{ fontSize: '0.8125rem', padding: '0.35rem 0.75rem' }}
                  >
                    ← Ver Enunciado
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
                  {submissionsHistory.map((s, idx) => {
                    const isSelected = submission?.id === s.id;
                    const score = s.score !== undefined && s.score !== null ? Math.round(s.score) : null;
                    const scoreColors = score !== null ? getScoreColorConfig(score) : null;

                    return (
                      <div
                        key={s.id}
                        onClick={() => handleSelectHistorySubmission(s)}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.5rem',
                          padding: '0.75rem 1rem',
                          backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                          border: isSelected ? '1.5px solid #3b82f6' : '1px solid #e2e8f0',
                          borderRadius: '0.5rem',
                          cursor: 'pointer',
                          boxShadow: isSelected ? '0 1px 3px rgba(59, 130, 246, 0.15)' : 'none',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ fontWeight: 700, fontSize: '0.875rem', color: '#1e293b' }}>
                              Intento #{s.attemptNumber || (submissionsHistory.length - idx)}
                            </span>
                            {isSelected && (
                              <span
                                style={{
                                  fontSize: '0.7rem',
                                  padding: '0.1rem 0.4rem',
                                  borderRadius: '0.25rem',
                                  backgroundColor: '#dbeafe',
                                  color: '#1d4ed8',
                                  fontWeight: 600,
                                }}
                              >
                                ● Cargado en editor
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span
                              style={{
                                fontSize: '0.75rem',
                                padding: '0.15rem 0.5rem',
                                borderRadius: '0.25rem',
                                backgroundColor: '#f1f5f9',
                                color: '#475569',
                                fontWeight: 500,
                              }}
                            >
                              {s.language?.toLowerCase() === 'python' ? '🐍 Python' : '☕ Java'}
                            </span>

                            {score !== null ? (
                              <span
                                style={{
                                  fontSize: '0.75rem',
                                  fontWeight: 700,
                                  padding: '0.15rem 0.5rem',
                                  borderRadius: '0.25rem',
                                  backgroundColor: scoreColors?.bg || '#f1f5f9',
                                  color: scoreColors?.iconColor || '#334155',
                                  border: `1px solid ${scoreColors?.border || '#cbd5e1'}`,
                                }}
                              >
                                {score} / 100
                              </span>
                            ) : (
                              <span className={`badge ${s.status === 'FINISHED' ? 'badge-neutral' : 'badge-warning'}`} style={{ fontSize: '0.75rem' }}>
                                {s.status}
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: '#64748b' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <Clock size={13} />
                            <span>{new Date(s.createdAt).toLocaleString()}</span>
                          </div>

                          {s.totalTests !== undefined && s.totalTests > 0 && (
                            <span>
                              Tests: <strong>{s.testsPassed || 0} / {s.totalTests}</strong> superados
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const renderHorizontalSplitter = (splitterIndex: 1 | 2 = 1) => {
    if (isSmallScreen) return null;
    const isActive = draggingColSplitter === splitterIndex;
    return (
      <div
        onMouseDown={() => setDraggingColSplitter(splitterIndex)}
        onTouchStart={() => setDraggingColSplitter(splitterIndex)}
        style={{
          width: '8px',
          cursor: 'col-resize',
          flexShrink: 0,
          userSelect: 'none',
          background: isActive ? '#3b82f6' : 'transparent',
          borderRadius: '4px',
          transition: 'background-color 0.15s ease',
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        title="Arrastra para redimensionar paneles"
      >
        <div
          style={{
            width: '3px',
            height: '36px',
            borderRadius: '2px',
            backgroundColor: isActive ? '#ffffff' : '#cbd5e1',
          }}
        />
      </div>
    );
  };

  const renderEditorPanel = (customStyle?: React.CSSProperties) => (
    <div
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        padding: isEditorCollapsed ? '0.375rem 1rem' : '0.75rem 1rem',
        overflow: 'hidden',
        marginBottom: 0,
        ...customStyle,
      }}
    >
      {/* Barra superior del Editor: 3 bloques (Izquierda, Centro, Derecha) */}
      <div
        onClick={canCollapseEditor ? toggleTopSlot : undefined}
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: isEditorCollapsed ? 'none' : '1px solid #e2e8f0',
          paddingBottom: isEditorCollapsed ? 0 : '0.45rem',
          marginBottom: isEditorCollapsed ? 0 : '0.5rem',
          height: isEditorCollapsed ? '100%' : 'auto',
          flexWrap: isEditorCollapsed ? 'nowrap' : 'wrap',
          gap: '0.5rem',
          flexShrink: 0,
          cursor: canCollapseEditor ? 'pointer' : 'default',
          userSelect: 'none',
        }}
        title={
          canCollapseEditor
            ? isEditorCollapsed
              ? 'Expandir panel'
              : 'Colapsar panel'
            : undefined
        }
      >
        {/* Bloque 1 (Izquierda): Código, Java / Python */}
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 'fit-content' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, fontSize: '0.875rem', color: '#1e293b' }}>
            <Code2 size={16} style={{ color: '#2563eb' }} />
            <span>Código</span>
          </div>

          {/* Selector de plantilla si hay múltiples y el código no ha sido modificado aún */}
          {availableTemplates.length > 1 && isUntouched ? (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                display: 'inline-flex',
                borderRadius: '0.375rem',
                border: '1px solid #cbd5e1',
                overflow: 'hidden',
                background: '#f8fafc',
              }}
            >
              {availableTemplates.map((lang) => {
                const isSel = selectedLang.toLowerCase() === lang.toLowerCase();
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => handleSelectLanguage(lang)}
                    style={{
                      padding: '0.15rem 0.55rem',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      border: 'none',
                      background: isSel ? '#2563eb' : 'transparent',
                      color: isSel ? '#ffffff' : '#64748b',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {lang.toLowerCase() === 'python' ? '🐍 PYTHON' : '☕ JAVA'}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="badge badge-neutral" style={{ fontSize: '0.75rem', padding: '0.15rem 0.5rem' }}>
              {currentLang === 'python' ? '🐍 Python' : '☕ Java'}
            </span>
          )}
        </div>

        {/* Bloque 2 (Centro): Copiar, Pegar */}
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}
        >
          <button
            type="button"
            onClick={handleCopyCode}
            className="btn-secondary"
            style={{
              padding: '0.3rem 0.5rem',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title={copiedFeedback ? 'Copiado al portapapeles' : 'Copiar todo el código al portapapeles'}
          >
            {copiedFeedback ? <Check size={16} style={{ color: '#16a34a' }} /> : <Copy size={16} />}
          </button>

          <button
            type="button"
            onClick={handlePasteCode}
            className="btn-secondary"
            style={{
              padding: '0.3rem 0.5rem',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title="Pegar del portapapeles borrando todo el contenido actual"
          >
            <Clipboard size={16} />
          </button>
        </div>

        {/* Bloque 3 (Derecha): Guardar, Plantilla, Probar, Enviar */}
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.35rem', minWidth: 'fit-content' }}
        >
          <button
            type="button"
            onClick={handleSaveWorkspace}
            disabled={!canSave}
            className="btn-secondary"
            style={{
              padding: '0.3rem 0.5rem',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: !canSave ? 0.45 : 1,
              cursor: !canSave ? 'not-allowed' : 'pointer',
            }}
            title={
              saveStatus === 'saving'
                ? 'Guardando borrador...'
                : isDraftSaved
                  ? 'Borrador guardado'
                  : 'Guardar borrador (Ctrl+S)'
            }
          >
            {isDraftSaved ? (
              <SaveWithCheck size={16} />
            ) : (
              <Save size={16} />
            )}
          </button>

          {((exercise.starterCode && exercise.starterCode.trim().length > 0) || (exercise.starterTemplates && Object.keys(exercise.starterTemplates).length > 0)) && (
            <button
              type="button"
              onClick={handleResetTemplate}
              disabled={submitLoading}
              className="btn-secondary"
              style={{
                fontSize: '0.75rem',
                padding: '0.25rem 0.55rem',
                color: '#64748b',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
              }}
              title="Restablecer código a la plantilla inicial"
            >
              ↺ Plantilla
            </button>
          )}

          <div style={{ width: '1px', height: '16px', backgroundColor: '#e2e8f0', margin: '0 0.15rem' }} />

          {currentLang === 'java' && (
            <button
              type="button"
              onClick={() => {
                const targetIdx = activeTestTab < publicTests.length ? activeTestTab : 0;
                setStepperTestIdx(targetIdx);
                setIsStepperOpen(true);
              }}
              disabled={!hasCode}
              className="btn-secondary"
              style={{
                fontSize: '0.75rem',
                padding: '0.25rem 0.65rem',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                opacity: hasCode ? 1 : 0.5,
                cursor: hasCode ? 'pointer' : 'not-allowed',
                backgroundColor: '#eff6ff',
                color: '#1d4ed8',
                borderColor: '#bfdbfe',
              }}
              title="Depurar paso a paso con los casos de prueba públicos"
            >
              <Bug size={14} />
              Depurar
            </button>
          )}

          <button
            type="button"
            onClick={handlePreviewRun}
            disabled={!canPreview}
            className="btn-secondary"
            style={{
              fontSize: '0.75rem',
              padding: '0.25rem 0.65rem',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              opacity: canPreview ? 1 : 0.5,
              cursor: canPreview ? 'pointer' : 'not-allowed',
              backgroundColor: '#f1f5f9',
            }}
            title={canPreview ? 'Probar solución contra tests públicos' : 'Modifica el código para volver a probar'}
          >
            {previewLoading ? '⏳ Probando...' : '▶ Probar'}
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="btn-primary"
            style={{
              fontSize: '0.75rem',
              padding: '0.25rem 0.75rem',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              opacity: canSubmit ? 1 : 0.5,
              cursor: canSubmit ? 'pointer' : 'not-allowed',
            }}
            title={canSubmit ? 'Enviar solución oficial' : 'Modifica el código para realizar una nueva entrega'}
          >
            {submitLoading ? '⏳ Evaluando...' : '✓ Enviar'}
          </button>
        </div>
      </div>

      {/* Monaco Editor ocupando el 100% de la altura disponible */}
      {!isEditorCollapsed && (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <CodeEditor value={code} onChange={setCode} language={currentLang} disabled={submitLoading} height="100%" />
        </div>
      )}
    </div>
  );

  const renderVerticalSplitter = () => {
    if (isSmallScreen) return null;
    return (
      <div
        onMouseDown={() => setIsDraggingRightSplitter(true)}
        onTouchStart={() => setIsDraggingRightSplitter(true)}
        style={{
          height: '8px',
          cursor: 'row-resize',
          flexShrink: 0,
          userSelect: 'none',
          background: isDraggingRightSplitter ? '#3b82f6' : 'transparent',
          borderRadius: '4px',
          transition: 'background-color 0.15s ease',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10,
        }}
        title="Arrastra para redimensionar paneles"
      >
        <div
          style={{
            width: '36px',
            height: '3px',
            borderRadius: '2px',
            backgroundColor: isDraggingRightSplitter ? '#ffffff' : '#cbd5e1',
          }}
        />
      </div>
    );
  };

  const renderTestResultsPanel = (customStyle?: React.CSSProperties) => {
    const isEffectiveColumnMode = !isSmallScreen && isColumnMode;
    const isVerticalCollapsed = !isSmallScreen && !isColumnMode && collapsedVerticalSlot === 'bottom';

    if (isEffectiveColumnMode && isTestColumnCollapsed) {
      return (
        <div
          className="card"
          onClick={toggleTestPanel}
          style={{
            width: '44px',
            minWidth: '44px',
            height: '100%',
            boxSizing: 'border-box',
            padding: '0.75rem 0.25rem',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: 'pointer',
            userSelect: 'none',
            overflow: 'visible',
            backgroundColor: '#f8fafc',
            position: 'relative',
            ...customStyle,
          }}
          title="Expandir panel de tests"
        >
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
            <Terminal size={16} style={{ color: '#64748b' }} />
            <span
              style={{
                writingMode: 'vertical-rl',
                transform: 'rotate(180deg)',
                fontSize: '0.8125rem',
                fontWeight: 600,
                color: '#334155',
                letterSpacing: '0.05em',
                whiteSpace: 'nowrap',
              }}
            >
              Test Result ({testSummary.counterText})
            </span>
          </div>

          <div style={{ position: 'relative' }} ref={placementMenuRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsPlacementMenuOpen((prev) => !prev);
              }}
              className="btn-secondary"
              style={{
                padding: '0.2rem',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '0.375rem',
                color: '#475569',
                cursor: 'pointer',
              }}
              title="Recolocar panel de resultados"
            >
              <PlacementIcon type={testPanelPlacement} />
            </button>

            {isPlacementMenuOpen && (
              <div
                style={{
                  position: 'absolute',
                  bottom: '100%',
                  left: testPanelPlacement === 'right-column' ? 'auto' : 0,
                  right: testPanelPlacement === 'right-column' ? 0 : 'auto',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '0.5rem',
                  boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
                  zIndex: 100,
                  minWidth: '220px',
                  padding: '0.35rem 0',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                {PLACEMENT_OPTIONS.map((opt) => {
                  const isSelected = testPanelPlacement === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTestPanelPlacement(opt.id);
                        if (opt.id === 'middle-column' || opt.id === 'right-column') {
                          setCollapsedVerticalSlot('none');
                        }
                        setIsPlacementMenuOpen(false);
                        try {
                          localStorage.setItem('benigascode_test_panel_placement', opt.id);
                        } catch {
                          // Ignore
                        }
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.625rem',
                        width: '100%',
                        padding: '0.45rem 0.75rem',
                        border: 'none',
                        background: isSelected ? '#eff6ff' : 'transparent',
                        color: isSelected ? '#1d4ed8' : '#334155',
                        fontWeight: isSelected ? 600 : 400,
                        fontSize: '0.8125rem',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'background-color 0.1s ease',
                      }}
                      onMouseEnter={(e) => {
                        if (!isSelected) e.currentTarget.style.backgroundColor = '#f8fafc';
                      }}
                      onMouseLeave={(e) => {
                        if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                      }}
                    >
                      <PlacementIcon type={opt.id} />
                      <span style={{ flex: 1 }}>{opt.label}</span>
                      {isSelected && <span style={{ fontSize: '0.875rem' }}>✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        className="card"
        style={{
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
          overflow: 'hidden',
          position: 'relative',
          ...customStyle,
        }}
      >
        {/* Barra superior de Test Result */}
        <div
          onClick={toggleTestPanel}
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: isVerticalCollapsed ? 'none' : '1px solid #e2e8f0',
            paddingBottom: isVerticalCollapsed ? 0 : '0.45rem',
            marginBottom: isVerticalCollapsed ? 0 : '0.6rem',
            height: isVerticalCollapsed ? '100%' : 'auto',
            flexWrap: isVerticalCollapsed ? 'nowrap' : 'wrap',
            gap: '0.5rem',
            flexShrink: 0,
            cursor: 'pointer',
            userSelect: 'none',
          }}
          title={isVerticalCollapsed ? 'Expandir panel de tests' : 'Colapsar panel de tests'}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, fontSize: '0.875rem', color: '#1e293b' }}>
              <Terminal size={15} style={{ color: '#64748b' }} />
              <span>Test Result</span>
            </div>

            <span
              style={{
                fontSize: '0.8125rem',
                fontWeight: 600,
                color: '#334155',
                backgroundColor: '#f1f5f9',
                padding: '0.2rem 0.55rem',
                borderRadius: '0.375rem',
                border: '1px solid #e2e8f0',
              }}
            >
              {testSummary.counterText}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span
              className={`badge ${testSummary.badgeClass}`}
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                letterSpacing: '0.03em',
                padding: '0.25rem 0.65rem',
              }}
            >
              {testSummary.statusText}
            </span>

            <div style={{ position: 'relative' }} ref={placementMenuRef}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsPlacementMenuOpen((prev) => !prev);
                }}
                className="btn-secondary"
                style={{
                  padding: '0.25rem 0.45rem',
                  fontSize: '0.75rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  borderRadius: '0.375rem',
                  color: '#475569',
                  cursor: 'pointer',
                  backgroundColor: isPlacementMenuOpen ? '#e2e8f0' : undefined,
                }}
                title="Recolocar panel de resultados"
              >
                <PlacementIcon type={testPanelPlacement} />
              </button>

              {isPlacementMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 4px)',
                    right: 0,
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '0.5rem',
                    boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
                    zIndex: 100,
                    minWidth: '220px',
                    padding: '0.35rem 0',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {PLACEMENT_OPTIONS.map((opt) => {
                    const isSelected = testPanelPlacement === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTestPanelPlacement(opt.id);
                          if (opt.id === 'middle-column' || opt.id === 'right-column') {
                            setCollapsedVerticalSlot('none');
                          }
                          setIsPlacementMenuOpen(false);
                          try {
                            localStorage.setItem('benigascode_test_panel_placement', opt.id);
                          } catch {
                            // Ignore
                          }
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.625rem',
                          width: '100%',
                          padding: '0.45rem 0.75rem',
                          border: 'none',
                          background: isSelected ? '#eff6ff' : 'transparent',
                          color: isSelected ? '#1d4ed8' : '#334155',
                          fontWeight: isSelected ? 600 : 400,
                          fontSize: '0.8125rem',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'background-color 0.1s ease',
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) e.currentTarget.style.backgroundColor = '#f8fafc';
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                        }}
                      >
                        <PlacementIcon type={opt.id} />
                        <span style={{ flex: 1 }}>{opt.label}</span>
                        {isSelected && <span style={{ fontSize: '0.875rem' }}>✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Contenido del resultado de pruebas */}
        {!isVerticalCollapsed && (
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: isSmallScreen ? 'visible' : 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              paddingRight: isSmallScreen ? 0 : '2px',
            }}
          >
            {errorMsg && (
              <div style={{ backgroundColor: '#fee2e2', color: '#b91c1c', padding: '0.75rem', borderRadius: '0.375rem', fontSize: '0.875rem' }}>
                {errorMsg}
              </div>
            )}

            {(previewLoading || submitLoading) && (
              <div style={{ padding: '0.75rem 1rem', display: 'flex', alignItems: 'center', gap: '0.75rem', color: '#1d4ed8', backgroundColor: '#eff6ff', borderRadius: '0.375rem', border: '1px solid #bfdbfe' }}>
                <span style={{ fontSize: '1.25rem' }}>⏳</span>
                <span style={{ fontSize: '0.8125rem' }}>
                  {previewLoading
                    ? `Ejecutando pruebas preliminares públicas en el sandbox de ${currentLang === 'python' ? 'Python 3' : 'Java 26'}...`
                    : `Evaluando entrega oficial en el sandbox de ${currentLang === 'python' ? 'Python 3' : 'Java 26'}...`}
                </span>
              </div>
            )}

            {evaluation && !submitLoading && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', paddingBottom: '0.5rem', borderBottom: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                  <span style={{ fontSize: '1.5rem', fontWeight: 800, color: evaluation.score >= 100 ? '#15803d' : evaluation.score > 0 ? '#d97706' : '#b91c1c' }}>
                    {evaluation.score}
                  </span>
                  <span style={{ fontSize: '0.875rem', color: '#64748b', fontWeight: 600 }}>/ 100 pts</span>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', fontSize: '0.75rem', color: '#475569', backgroundColor: '#f8fafc', padding: '0.3rem 0.6rem', borderRadius: '0.375rem', border: '1px solid #e2e8f0' }}>
                  <span>Superados: <strong style={{ color: '#0f172a' }}>{evaluation.passedTests || 0} / {evaluation.totalTests || 0}</strong></span>
                  <span style={{ color: '#cbd5e1' }}>•</span>
                  <span>Públicos: <strong style={{ color: '#0f172a' }}>{evaluation.passedPublicTests || 0} / {evaluation.totalPublicTests || 0}</strong></span>
                  <span style={{ color: '#cbd5e1' }}>•</span>
                  <span>Privados: <strong style={{ color: '#0f172a' }}>{evaluation.passedPrivateTests || 0} / {evaluation.totalPrivateTests || 0}</strong></span>
                </div>
              </div>
            )}

            {previewResult && !previewLoading && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Sandbox: {previewResult.runtimeId?.includes('python') || currentLang === 'python' ? 'Python 3' : 'Java 26'}
                </span>
                <span className={`badge ${previewResult.compileSuccess ? 'badge-success' : 'badge-danger'}`} style={{ fontSize: '0.75rem' }}>
                  {previewResult.compileSuccess ? 'Compilación OK' : 'Error de Compilación'}
                </span>
              </div>
            )}

            {previewResult && !previewResult.compileSuccess && (
              <div style={{ color: '#b91c1c', fontSize: '0.8125rem' }}>
                <pre style={{ background: '#f8fafc', color: '#b91c1c', border: '1px solid #fecaca', padding: '0.5rem', borderRadius: '0.25rem', overflowX: 'auto', margin: 0, whiteSpace: 'pre-wrap' }}>
                  {previewResult.compileStderr || previewResult.compileStdout}
                </pre>
              </div>
            )}

            {evaluation && evaluation.status === 'COMPILE_ERROR' && evaluation.compileStderr && (
              <div style={{ color: '#b91c1c', fontSize: '0.8125rem' }}>
                <pre style={{ background: '#1e293b', color: '#f87171', padding: '0.75rem', borderRadius: '0.375rem', fontSize: '0.8125rem', overflowX: 'auto', margin: 0, whiteSpace: 'pre-wrap' }}>
                  {evaluation.compileStderr}
                </pre>
              </div>
            )}

            {/* Pestañas de tests (una por test) con título coloreado según resultado */}
            {displayTests.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem', flex: 1, minHeight: 0 }}>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: '0.35rem',
                    borderBottom: '1px solid #e2e8f0',
                    paddingBottom: '0.45rem',
                    flexShrink: 0,
                  }}
                >
                  {displayTests.map((t, idx) => {
                    const isSelected = activeTestTab === idx;
                    const statusInfo = getTestStatusInfo(t.status);
                    return (
                      <button
                        key={t.id || idx}
                        type="button"
                        onClick={() => setActiveTestTab(idx)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.25rem 0.55rem',
                          borderRadius: '0.375rem',
                          border: isSelected ? `1px solid ${statusInfo.borderColor}` : '1px solid transparent',
                          backgroundColor: isSelected ? statusInfo.bgColor : 'transparent',
                          color: statusInfo.color,
                          fontSize: '0.8125rem',
                          fontWeight: isSelected ? 700 : 500,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          transition: 'all 0.15s ease',
                          outline: 'none',
                        }}
                        title={`${t.name} (${t.isPublic ? 'Público' : 'Privado'}, ${statusInfo.label})`}
                      >
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: '16px',
                            height: '16px',
                            borderRadius: '50%',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            backgroundColor: isSelected ? statusInfo.color : '#e2e8f0',
                            color: isSelected ? '#ffffff' : statusInfo.color,
                          }}
                        >
                          {statusInfo.icon}
                        </span>
                        <span style={{ color: statusInfo.color }}>
                          #{idx + 1}
                        </span>
                        {!t.isPublic && (
                          <Lock size={12} style={{ color: statusInfo.color, opacity: 0.85 }} />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Detalle del test activo */}
                {displayTests[activeTestTab] && (() => {
                  const curTest = displayTests[activeTestTab];
                  const statusInfo = getTestStatusInfo(curTest.status);

                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem', overflowY: 'auto' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8125rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.875rem', color: '#1e293b' }}>
                            #{activeTestTab + 1}
                          </span>
                          <span style={{ fontWeight: 700, color: statusInfo.color }}>
                            {statusInfo.icon} {statusInfo.label}
                          </span>
                          {curTest.durationMs !== undefined && (
                            <span style={{ color: '#64748b', fontSize: '0.75rem' }}>
                              ({curTest.durationMs}ms)
                            </span>
                          )}
                        </div>
                        {!curTest.isPublic ? (
                          <span className="badge badge-neutral" style={{ fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                            <Lock size={11} /> Test Privado
                          </span>
                        ) : (
                          <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>
                            Test Público
                          </span>
                        )}
                      </div>

                      {curTest.stderr && (
                        <div style={{ fontSize: '0.8125rem' }}>
                          <div style={{ color: '#dc2626', fontWeight: 600, marginBottom: '0.2rem', fontSize: '0.75rem' }}>
                            Error / Traza:
                          </div>
                          <pre style={{ margin: 0, padding: '0.5rem', background: '#fee2e2', border: '1px solid #fecaca', borderRadius: '0.375rem', whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '0.8125rem', color: '#b91c1c' }}>
                            {curTest.stderr}
                          </pre>
                        </div>
                      )}

                      {!curTest.isPublic ? (
                        <div style={{ padding: '0.75rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.375rem', fontSize: '0.8125rem', color: '#64748b' }}>
                          Este es un caso de prueba privado. Los datos de entrada y salida esperada están ocultos.
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.8125rem' }}>
                          <div>
                            <div style={{ color: '#475569', fontWeight: 600, marginBottom: '0.2rem', fontSize: '0.75rem' }}>
                              Entrada:
                            </div>
                            <pre style={{ margin: 0, padding: '0.5rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.375rem', whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '0.8125rem' }}>
                              {curTest.input !== undefined && curTest.input !== '' ? curTest.input : <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>&lt;sin entrada&gt;</span>}
                            </pre>
                          </div>

                          <div>
                            <div style={{ color: '#475569', fontWeight: 600, marginBottom: '0.2rem', fontSize: '0.75rem' }}>
                              Salida esperada:
                            </div>
                            <pre style={{ margin: 0, padding: '0.5rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '0.375rem', whiteSpace: 'pre-wrap', fontFamily: 'monospace', fontSize: '0.8125rem' }}>
                              {curTest.expectedOutput !== undefined && curTest.expectedOutput !== '' ? curTest.expectedOutput : <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>&lt;vacío&gt;</span>}
                            </pre>
                          </div>

                          {curTest.actualOutput !== undefined && (
                            <div>
                              <div style={{ color: curTest.status === 'PASSED' ? '#16a34a' : '#dc2626', fontWeight: 600, marginBottom: '0.2rem', fontSize: '0.75rem' }}>
                                Tu salida:
                              </div>
                              <pre
                                style={{
                                  margin: 0,
                                  padding: '0.5rem',
                                  background: curTest.status === 'PASSED' ? '#f0fdf4' : '#fef2f2',
                                  border: `1px solid ${curTest.status === 'PASSED' ? '#bbf7d0' : '#fecaca'}`,
                                  borderRadius: '0.375rem',
                                  whiteSpace: 'pre-wrap',
                                  fontFamily: 'monospace',
                                  fontSize: '0.8125rem',
                                  color: curTest.status === 'PASSED' ? '#15803d' : '#991b1b',
                                }}
                              >
                                {curTest.actualOutput !== '' ? curTest.actualOutput : <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>&lt;vacío&gt;</span>}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {!previewLoading && !submitLoading && !previewResult && !evaluation && !errorMsg && displayTests.length === 0 && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flex: 1,
                  minHeight: '100px',
                  color: '#94a3b8',
                  textAlign: 'center',
                  padding: '1.5rem',
                }}
              >
                <p style={{ margin: 0, fontSize: '0.875rem' }}>
                  Pulsa <strong>▶ Probar</strong> para verificar tu código con los tests públicos o <strong>✓ Entregar</strong> para la evaluación oficial.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderLayout = () => {
    if (isSmallScreen) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', width: '100%' }}>
          {renderStatementPanel({ width: '100%', height: 'auto', minHeight: '300px' })}
          {renderEditorPanel({ width: '100%', height: 'auto', minHeight: '400px' })}
          {renderTestResultsPanel({ width: '100%', height: 'auto', minHeight: '260px' })}
        </div>
      );
    }

    const isTopCollapsed = collapsedVerticalSlot === 'top';
    const isBottomCollapsed = collapsedVerticalSlot === 'bottom';

    const topSlotHeight = isTopCollapsed
      ? `${TEST_PANEL_HEADER_HEIGHT}px`
      : isBottomCollapsed
        ? `calc(100% - ${TEST_PANEL_HEADER_HEIGHT + 8}px)`
        : `calc(${rightTopPanelRatio}% - 4px)`;

    const bottomSlotHeight = isBottomCollapsed
      ? `${TEST_PANEL_HEADER_HEIGHT}px`
      : isTopCollapsed
        ? `calc(100% - ${TEST_PANEL_HEADER_HEIGHT + 8}px)`
        : `calc(${100 - rightTopPanelRatio}% - 4px)`;

    if (testPanelPlacement === 'bottom-full') {
      return (
        <div
          ref={rightContainerRef}
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            height: '100%',
            overflow: 'hidden',
          }}
        >
          {/* Fila superior (TopSlot): Problema + Splitter Horizontal + Código */}
          <div
            ref={splitContainerRef}
            style={{
              display: 'flex',
              flexDirection: 'row',
              width: '100%',
              height: topSlotHeight,
              minHeight: isTopCollapsed ? `${TEST_PANEL_HEADER_HEIGHT}px` : '95px',
              overflow: 'hidden',
              transition: isDraggingRightSplitter ? 'none' : 'height 0.2s ease',
              userSelect: draggingColSplitter ? 'none' : 'auto',
            }}
          >
            {renderStatementPanel({
              width: `calc(${leftPanelRatio}% - 4px)`,
              height: '100%',
              minWidth: '200px',
              maxWidth: '80%',
            })}

            {renderHorizontalSplitter(1)}

            {renderEditorPanel({
              width: `calc(${100 - leftPanelRatio}% - 4px)`,
              height: '100%',
              minWidth: '240px',
              flex: 1,
            })}
          </div>

          {renderVerticalSplitter()}

          {renderTestResultsPanel({
            width: '100%',
            height: bottomSlotHeight,
            minHeight: isBottomCollapsed ? `${TEST_PANEL_HEADER_HEIGHT}px` : '95px',
            padding: isBottomCollapsed ? '0.375rem 1rem' : '0.75rem 1rem',
            transition: isDraggingRightSplitter ? 'none' : 'height 0.2s ease, padding 0.2s ease',
          })}
        </div>
      );
    }

    if (testPanelPlacement === 'bottom-left') {
      return (
        <div
          ref={splitContainerRef}
          style={{
            display: 'flex',
            flexDirection: 'row',
            width: '100%',
            height: '100%',
            overflow: 'hidden',
            userSelect: draggingColSplitter ? 'none' : 'auto',
          }}
        >
          {/* Columna Izquierda: Problema (TopSlot) + Resultados Tests (BottomSlot) */}
          <div
            ref={rightContainerRef}
            style={{
              width: `calc(${leftPanelRatio}% - 4px)`,
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              minWidth: '200px',
              maxWidth: '80%',
              overflow: 'hidden',
            }}
          >
            {renderStatementPanel({
              height: topSlotHeight,
              minHeight: isTopCollapsed ? `${TEST_PANEL_HEADER_HEIGHT}px` : '95px',
              transition: isDraggingRightSplitter ? 'none' : 'height 0.2s ease, padding 0.2s ease',
            })}

            {renderVerticalSplitter()}

            {renderTestResultsPanel({
              height: bottomSlotHeight,
              minHeight: isBottomCollapsed ? `${TEST_PANEL_HEADER_HEIGHT}px` : '95px',
              padding: isBottomCollapsed ? '0.375rem 1rem' : '0.75rem 1rem',
              transition: isDraggingRightSplitter ? 'none' : 'height 0.2s ease, padding 0.2s ease',
            })}
          </div>

          {renderHorizontalSplitter(1)}

          {/* Columna Derecha: Código altura completa */}
          {renderEditorPanel({
            width: `calc(${100 - leftPanelRatio}% - 4px)`,
            height: '100%',
            minWidth: '240px',
            flex: 1,
          })}
        </div>
      );
    }

    if (testPanelPlacement === 'middle-column') {
      return (
        <div
          ref={splitContainerRef}
          style={{
            display: 'flex',
            flexDirection: 'row',
            width: '100%',
            height: '100%',
            overflow: 'hidden',
            userSelect: draggingColSplitter ? 'none' : 'auto',
          }}
        >
          {/* Columna 1: Problema */}
          {renderStatementPanel({
            width: isTestColumnCollapsed
              ? `calc(${leftPanelRatio}% - 26px)`
              : `calc(${threeColRatios[0]}% - 5.33px)`,
            height: '100%',
            minWidth: '160px',
            transition: draggingColSplitter ? 'none' : 'width 0.2s ease',
          })}

          {renderHorizontalSplitter(1)}

          {/* Columna 2: Resultados de Tests */}
          {renderTestResultsPanel({
            width: isTestColumnCollapsed ? '44px' : `calc(${threeColRatios[1]}% - 5.33px)`,
            minWidth: isTestColumnCollapsed ? '44px' : '160px',
            height: '100%',
            padding: isTestColumnCollapsed ? '0.75rem 0.25rem' : '0.75rem 1rem',
            transition: draggingColSplitter ? 'none' : 'width 0.2s ease',
          })}

          {isTestColumnCollapsed ? (
            <div style={{ width: '8px', flexShrink: 0 }} />
          ) : (
            renderHorizontalSplitter(2)
          )}

          {/* Columna 3: Código */}
          {renderEditorPanel({
            width: isTestColumnCollapsed
              ? `calc(${100 - leftPanelRatio}% - 26px)`
              : `calc(${threeColRatios[2]}% - 5.33px)`,
            height: '100%',
            minWidth: '160px',
            flex: 1,
            transition: draggingColSplitter ? 'none' : 'width 0.2s ease',
          })}
        </div>
      );
    }

    if (testPanelPlacement === 'right-column') {
      return (
        <div
          ref={splitContainerRef}
          style={{
            display: 'flex',
            flexDirection: 'row',
            width: '100%',
            height: '100%',
            overflow: 'hidden',
            userSelect: draggingColSplitter ? 'none' : 'auto',
          }}
        >
          {/* Columna 1: Problema */}
          {renderStatementPanel({
            width: isTestColumnCollapsed
              ? `calc(${leftPanelRatio}% - 26px)`
              : `calc(${threeColRatios[0]}% - 5.33px)`,
            height: '100%',
            minWidth: '160px',
            transition: draggingColSplitter ? 'none' : 'width 0.2s ease',
          })}

          {renderHorizontalSplitter(1)}

          {/* Columna 2: Código */}
          {renderEditorPanel({
            width: isTestColumnCollapsed
              ? `calc(${100 - leftPanelRatio}% - 26px)`
              : `calc(${threeColRatios[1]}% - 5.33px)`,
            height: '100%',
            minWidth: '160px',
            flex: isTestColumnCollapsed ? 1 : undefined,
            transition: draggingColSplitter ? 'none' : 'width 0.2s ease',
          })}

          {isTestColumnCollapsed ? (
            <div style={{ width: '8px', flexShrink: 0 }} />
          ) : (
            renderHorizontalSplitter(2)
          )}

          {/* Columna 3: Resultados de Tests */}
          {renderTestResultsPanel({
            width: isTestColumnCollapsed ? '44px' : `calc(${threeColRatios[2]}% - 5.33px)`,
            minWidth: isTestColumnCollapsed ? '44px' : '160px',
            height: '100%',
            flex: isTestColumnCollapsed ? undefined : 1,
            padding: isTestColumnCollapsed ? '0.75rem 0.25rem' : '0.75rem 1rem',
            transition: draggingColSplitter ? 'none' : 'width 0.2s ease',
          })}
        </div>
      );
    }

    // Default: 'bottom-right'
    return (
      <div
        ref={splitContainerRef}
        style={{
          display: 'flex',
          flexDirection: 'row',
          width: '100%',
          height: '100%',
          overflow: 'hidden',
          userSelect: draggingColSplitter ? 'none' : 'auto',
        }}
      >
        {/* Columna Izquierda: Problema altura completa */}
        {renderStatementPanel({
          width: `calc(${leftPanelRatio}% - 4px)`,
          height: '100%',
          minWidth: '200px',
          maxWidth: '80%',
        })}

        {renderHorizontalSplitter(1)}

        {/* Columna Derecha: Código (TopSlot) + Resultados Tests (BottomSlot) */}
        <div
          ref={rightContainerRef}
          style={{
            width: `calc(${100 - leftPanelRatio}% - 4px)`,
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            minWidth: '240px',
            overflow: 'hidden',
          }}
        >
          {renderEditorPanel({
            height: topSlotHeight,
            minHeight: isTopCollapsed ? `${TEST_PANEL_HEADER_HEIGHT}px` : '95px',
            transition: isDraggingRightSplitter ? 'none' : 'height 0.2s ease, padding 0.2s ease',
          })}

          {renderVerticalSplitter()}

          {renderTestResultsPanel({
            height: bottomSlotHeight,
            minHeight: isBottomCollapsed ? `${TEST_PANEL_HEADER_HEIGHT}px` : '95px',
            padding: isBottomCollapsed ? '0.375rem 1rem' : '0.75rem 1rem',
            transition: isDraggingRightSplitter ? 'none' : 'height 0.2s ease, padding 0.2s ease',
          })}
        </div>
      </div>
    );
  };

  return (
    <div
      style={{
        width: '100%',
        maxWidth: '100%',
        height: isSmallScreen ? 'auto' : 'calc(100vh - 65px)',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        padding: '6px',
      }}
    >
      {renderLayout()}
      {currentLang === 'java' && (
        <DebugStepperModal
          isOpen={isStepperOpen}
          onClose={() => setIsStepperOpen(false)}
          initialCode={code}
          publicTests={publicTests}
          initialTestIndex={stepperTestIdx}
          onApplyCode={setCode}
        />
      )}
    </div>
  );
};
