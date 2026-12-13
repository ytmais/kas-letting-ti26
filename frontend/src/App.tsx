import { GoogleOAuthProvider } from '@react-oauth/google';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { dataSourceConfig, kasConfig } from './config/kasConfig';
import { AuthProvider } from './context/AuthContext';
import { AdminPage } from './pages/AdminPage';
import { BayarPage } from './pages/BayarPage';
import { BelajarPage } from './pages/BelajarPage';
import { CatatanPage } from './pages/CatatanPage';
import { HomePage } from './pages/HomePage';

function AppRoutes() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/bayar" element={<BayarPage />} />
          <Route path="/catatan" element={<CatatanPage />} />
          <Route path="/belajar" element={<BelajarPage />} />
          <Route path={kasConfig.adminRoute} element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export function App() {
  if (dataSourceConfig.googleClientId) {
    return (
      <GoogleOAuthProvider clientId={dataSourceConfig.googleClientId}>
        <AppRoutes />
      </GoogleOAuthProvider>
    );
  }
  return <AppRoutes />;
}

export default App;
