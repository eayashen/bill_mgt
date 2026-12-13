import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LoginPage } from './components/LoginPage';
import { ProfileTab } from './components/ProfileTab';
import { TemplatePreviewModal } from './components/TemplatePreviewModal';
import { type MainTab, TopNavbar } from './components/TopNavbar';
import { UserManagementTab } from './components/UserManagementTab';
import { WorkTab } from './components/WorkTab';

const DashboardShell: React.FC = () => {
  const { user, loading } = useAuth();
  const [activeTab, setActiveTab] = useState<MainTab>('work');
  const [templateOpen, setTemplateOpen] = useState(false);

  useEffect(() => {
    if (!user) return;
    if (user.is_super_admin) {
      setActiveTab('users');
    } else if (user.allowed_modes.length) {
      setActiveTab('work');
    } else {
      setActiveTab('profile');
    }
  }, [user?.id, user?.is_super_admin]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-[#64748B]">
        Loading session...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <TopNavbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenTemplatePreview={() => setTemplateOpen(true)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'profile' && <ProfileTab />}
        {activeTab === 'work' && (
          <WorkTab
            onGoToProfile={() => setActiveTab('profile')}
            onInspectTemplate={() => setTemplateOpen(true)}
          />
        )}
        {activeTab === 'users' && user.is_super_admin && <UserManagementTab />}
      </main>

      <TemplatePreviewModal
        open={templateOpen}
        onClose={() => setTemplateOpen(false)}
      />
    </div>
  );
};

export function App() {
  return (
    <AuthProvider>
      <DashboardShell />
    </AuthProvider>
  );
}

export default App;
