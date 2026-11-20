'use client';

import RoleShell from '@/components/RoleShell';
import TeacherWorkspace from '@/components/workspace/TeacherWorkspace';
import { WorkspaceProvider } from '@/components/workspace/WorkspaceProvider';

/** Every teacher page shares one frame: sign-in guard, header, sidebar, class and section choice. */
export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleShell allow={['teacher']} title="Teacher" wide frame={false}>
      {() => (
        <WorkspaceProvider>
          <TeacherWorkspace>{children}</TeacherWorkspace>
        </WorkspaceProvider>
      )}
    </RoleShell>
  );
}
