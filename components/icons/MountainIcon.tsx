
import React from 'react';
const MountainIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={className || "w-full h-full"}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 19.5h16.5m-16.5 0l4.5-8.25L12 16.5l3.75-6.75 4.5 8.25m-16.5 0V21" />
  </svg>
);
export default MountainIcon;