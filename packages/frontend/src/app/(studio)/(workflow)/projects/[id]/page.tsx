'use client';

import { Suspense } from 'react';
import ProjectDetailScreen from '@/features/workflow/projects/screens/ProjectDetailScreen';

export default function ProjectDetailPage() {
    return (
        <Suspense fallback={null}>
            <ProjectDetailScreen />
        </Suspense>
    );
}
