import React, { useEffect, useState, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { User } from './types';
import { api } from './services/api';
import { Navbar } from './components/Navbar';
import { LoginPage } from './pages/LoginPage';
import { StudentDashboard } from './pages/StudentDashboard';
import { StudentSpaceDetailView } from './pages/StudentSpaceDetailView';
import { StudentCollectionsView } from './pages/StudentCollectionsView';
import { StudentHistoryView } from './pages/StudentHistoryView';
import { StudentExportView } from './pages/StudentExportView';
import { ExerciseView } from './pages/ExerciseView';
import { TeacherDashboard } from './pages/TeacherDashboard';
import { TeacherActivityView } from './pages/TeacherActivityView';
import { TeacherSpacesView } from './pages/TeacherSpacesView';
import { TeacherActivitiesView } from './pages/TeacherActivitiesView';
import { CollectionDetailView } from './pages/CollectionDetailView';
import { GitHubCallbackView } from './pages/GitHubCallbackView';
import { TeacherExercisesView } from './pages/TeacherExercisesView';
import { TeacherCollectionsView } from './pages/TeacherCollectionsView';
import { StudentInsightsView } from './pages/StudentInsightsView';
import { TeacherInsightsView } from './pages/TeacherInsightsView';
import { TeacherSubmissionsView } from './pages/TeacherSubmissionsView';
import { RegisterPage } from './pages/RegisterPage';
import { TeacherStudentsView } from './pages/TeacherStudentsView';
import { TeacherAdminView } from './pages/TeacherAdminView';
import { TeacherLiveView } from './pages/TeacherLiveView';
import { TeacherGradingView } from './pages/TeacherGradingView';

const StudentExamStateSync: React.FC<{
  user: User | null;
  onRefreshUser: () => void;
}> = ({ user, onRefreshUser }) => {
  const location = useLocation();

  useEffect(() => {
    if (!user || user.role !== 'STUDENT') return;
    onRefreshUser();
  }, [location.pathname, user?.id, user?.role, onRefreshUser]);

  useEffect(() => {
    if (!user || user.role !== 'STUDENT') return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        onRefreshUser();
      }
    };
    const handleForceRefresh = () => {
      onRefreshUser();
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        onRefreshUser();
      }
    }, 20000);

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('benigascode:refresh-me', handleForceRefresh);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('benigascode:refresh-me', handleForceRefresh);
    };
  }, [user?.id, user?.role, onRefreshUser]);

  return null;
};

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(() => {
    api.getMe()
      .then((fresh) => {
        setUser((prev) => {
          if (
            prev &&
            prev.id === fresh.id &&
            prev.role === fresh.role &&
            Boolean(prev.examMode) === Boolean(fresh.examMode) &&
            prev.fullName === fresh.fullName &&
            prev.avatarUrl === fresh.avatarUrl
          ) {
            return prev;
          }
          return fresh;
        });
      })
      .catch(() => {
        // Ignorar fallos transitorios de red durante el refresco en segundo plano
      });
  }, []);

  useEffect(() => {
    api.getMe()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: '#64748b' }}>Iniciando Benigascode...</p>
      </div>
    );
  }

  const isStudentInExam = Boolean(user && user.role === 'STUDENT' && user.examMode);

  return (
    <BrowserRouter>
      <StudentExamStateSync user={user} onRefreshUser={refreshMe} />
      <Navbar user={user} onLogout={() => setUser(null)} />
      <main>
        <Routes>
          <Route
            path="/login"
            element={
              user ? (
                <Navigate to={user.role === 'TEACHER' || user.role === 'ADMIN' ? "/teacher" : "/"} replace />
              ) : (
                <LoginPage onLoginSuccess={setUser} />
              )
            }
          />
          <Route
            path="/register"
            element={
              user ? (
                <Navigate to={user.role === 'TEACHER' || user.role === 'ADMIN' ? "/teacher" : "/"} replace />
              ) : (
                <RegisterPage />
              )
            }
          />
          <Route
            path="/auth/github/callback"
            element={<GitHubCallbackView onAuthSuccess={setUser} />}
          />

          {/* Rutas de Alumno */}
          <Route
            path="/"
            element={
              !user ? (
                <Navigate to="/login" replace />
              ) : user.role === 'TEACHER' || user.role === 'ADMIN' ? (
                <Navigate to="/teacher" replace />
              ) : (
                <StudentDashboard examMode={isStudentInExam} />
              )
            }
          />
          <Route
            path="/spaces/:spaceId"
            element={user ? <StudentSpaceDetailView /> : <Navigate to="/login" replace />}
          />
          <Route
            path="/collections"
            element={
              !user ? (
                <Navigate to="/login" replace />
              ) : isStudentInExam ? (
                <Navigate to="/" replace />
              ) : (
                <StudentCollectionsView />
              )
            }
          />
          <Route
            path="/collections/:collectionId"
            element={user ? <CollectionDetailView examMode={isStudentInExam} /> : <Navigate to="/login" replace />}
          />
          <Route
            path="/collections/:collectionId/exercise/:exerciseId"
            element={user ? <ExerciseView /> : <Navigate to="/login" replace />}
          />
          <Route
            path="/exercise/:exerciseId"
            element={user ? <ExerciseView /> : <Navigate to="/login" replace />}
          />
          <Route
            path="/history"
            element={
              !user ? (
                <Navigate to="/login" replace />
              ) : isStudentInExam ? (
                <Navigate to="/" replace />
              ) : (
                <StudentHistoryView />
              )
            }
          />
          <Route
            path="/progress"
            element={
              !user ? (
                <Navigate to="/login" replace />
              ) : isStudentInExam ? (
                <Navigate to="/" replace />
              ) : (
                <StudentInsightsView />
              )
            }
          />
          <Route
            path="/activity/:activityId/exercise/:exerciseId"
            element={
              !user ? (
                <Navigate to="/login" replace />
              ) : isStudentInExam ? (
                <Navigate to="/" replace />
              ) : (
                <ExerciseView />
              )
            }
          />
          <Route
            path="/export"
            element={
              !user ? (
                <Navigate to="/login" replace />
              ) : isStudentInExam ? (
                <Navigate to="/" replace />
              ) : (
                <StudentExportView />
              )
            }
          />

          {/* Rutas de Profesor */}
          <Route
            path="/teacher"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherDashboard />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/collections"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherCollectionsView />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/exercises"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherExercisesView />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/spaces"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherSpacesView />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/courses"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <Navigate to="/teacher/spaces" replace />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/students"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherStudentsView />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/admin"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherAdminView />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/teachers"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <Navigate to="/teacher/admin?tab=accounts&subtab=teachers" replace />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/invitations"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <Navigate to="/teacher/admin?tab=accounts&subtab=students&section=invitations" replace />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/sync"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <Navigate to="/teacher/admin?tab=sync" replace />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/activities"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherActivitiesView />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/courses/:courseId/submissions"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherActivityView />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/sync/github/callback"
            element={<GitHubCallbackView onAuthSuccess={setUser} />}
          />
          <Route
            path="/teacher/live"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherLiveView />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/insights"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherInsightsView />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/submissions"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherSubmissionsView />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/teacher/grading"
            element={
              user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? (
                <TeacherGradingView />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />

          {/* Ruta no encontrada */}
          <Route
            path="*"
            element={
              <div className="app-container" style={{ textAlign: 'center', padding: '4rem 1rem' }}>
                <div className="card" style={{ maxWidth: 500, margin: '0 auto', padding: '2rem' }}>
                  <h1 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#dc2626', marginBottom: '0.75rem' }}>
                    404 — Página no encontrada
                  </h1>
                  <p style={{ color: '#64748b', marginBottom: '1.5rem', fontSize: '0.9375rem' }}>
                    La ruta a la que intentas acceder no existe o no está disponible.
                  </p>
                  <Link
                    to={user && (user.role === 'TEACHER' || user.role === 'ADMIN') ? "/teacher" : "/"}
                    className="btn-primary"
                    style={{ textDecoration: 'none', display: 'inline-block' }}
                  >
                    Volver al Panel Principal
                  </Link>
                </div>
              </div>
            }
          />
        </Routes>
      </main>
    </BrowserRouter>
  );
};

export default App;

