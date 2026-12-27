import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed top-3 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#3A2E25] dark:bg-[#2F251E] text-[#FAF6F1] text-xs font-medium shadow-lg inline-flex items-center gap-2 whitespace-nowrap"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#F07F68]" />
      Offline mode — downloaded audiobooks remain playable
    </div>
  );
};
