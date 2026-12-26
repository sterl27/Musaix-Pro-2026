import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Architecture',
  description: 'How Musaix Pro moves from perception to reasoning, action, verification and adaptation.'
};

export default function ArchitectureLayout({ children }: { children: React.ReactNode }) {
  return children;
}
