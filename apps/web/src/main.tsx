import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import { useTheme } from './lib/theme';
import { App } from './App';
import { AuthProvider } from './features/auth/auth-context';
import { createQueryClient } from './lib/query';
import './index.css';

const queryClient = createQueryClient();

function ThemedToaster() {
  const { theme } = useTheme();
  // Top right, just below the 64px top bar so it never covers the search field or its buttons.
  return <Toaster theme={theme} position="top-right" offset={{ top: 72, right: 32 }} mobileOffset={{ top: 68, right: 16, left: 16 }} closeButton toastOptions={{ className: 'font-sans' }} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <App />
        <ThemedToaster />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
