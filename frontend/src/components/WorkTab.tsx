import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { DWTimeSheetPage } from '../pages/DWTimeSheetPage';
import { ApprovedWorkView } from './ApprovedWorkView';
import { CheckedWorkView } from './CheckedWorkView';
import { ReceivedWorkView } from './ReceivedWorkView';

interface WorkTabProps {
  onGoToProfile: () => void;
  onInspectTemplate: () => void;
}

export const WorkTab: React.FC<WorkTabProps> = ({ onGoToProfile, onInspectTemplate }) => {
  const { activeMode, user } = useAuth();
  const [receivedModule, setReceivedModule] = useState<'conveyance' | 'timesheet'>('conveyance');
  const isDwStaff = Boolean(user?.is_dw_staff);

  if (activeMode === 'Received') {
    if (isDwStaff && receivedModule === 'timesheet') {
      return (
        <DWTimeSheetPage
          onGoToProfile={onGoToProfile}
          onBackToConveyance={() => setReceivedModule('conveyance')}
        />
      );
    }
    return (
      <ReceivedWorkView
        onGoToProfile={onGoToProfile}
        onInspectTemplate={onInspectTemplate}
        onOpenTimeSheet={isDwStaff ? () => setReceivedModule('timesheet') : undefined}
      />
    );
  }
  if (activeMode === 'Checked') {
    return <CheckedWorkView onInspectTemplate={onInspectTemplate} />;
  }
  if (activeMode === 'Approved') {
    return <ApprovedWorkView onInspectTemplate={onInspectTemplate} />;
  }

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center text-sm text-[#64748B]">
      No operational modes are assigned to this account. Use User Management or Profile.
    </div>
  );
};
