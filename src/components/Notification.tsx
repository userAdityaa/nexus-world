interface NotificationProps {
  show: boolean;
  message: string;
}

export function Notification({ show, message }: NotificationProps) {
  return (
    <div
      className={`
        absolute bottom-20 left-1/2 -translate-x-1/2 z-30
        bg-[#1a1a2e]/95 backdrop-blur-sm border border-[#2d2d4a] 
        text-[#f1f5f9] text-sm px-4 py-2 rounded-full
        transition-all duration-300 pointer-events-none
        ${show ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'}
      `}
    >
      <span className="text-[#7c3aed] font-bold mr-1">E</span>
      {message}
    </div>
  );
}
