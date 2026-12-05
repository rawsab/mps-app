import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useViewer } from '@/app/auth';
import { ArrowUpRightIcon, MesocycleIcon, NutritionIcon, TrainingIcon } from '@/components/icons';
import { Alert, Badge, Breadcrumb, PageHeader, Panel, SectionHeading } from '@/components/ui';
import { DisclosureSummary } from '@/components/DisclosureSummary';
import { LoadingRegion, SkeletonRows } from '@/components/Skeleton';
import type { ServiceKind } from '@/domain/programs/contract';
import { NutritionProgramRow } from '@/features/nutrition/NutritionPages';
import { nutritionError } from '@/features/nutrition/api';
import { useNutritionPrograms } from '@/features/nutrition/programApi';
import { trainingErrorMessage, usePublishedPrograms } from '@/features/training/api';
import { ArchivedPrograms, PublishedProgramRow } from '@/features/training/TrainingPages';
import { clientProgramPath, SERVICE_LABELS } from '@/lib/services';

const ORDER: ServiceKind[] = ['mesocycle', 'personal_training', 'nutrition'];
const ICONS: Record<ServiceKind, ReactNode> = { mesocycle: <MesocycleIcon />, personal_training: <TrainingIcon />, nutrition: <NutritionIcon /> };

/** Current first, keeping the server's order otherwise. */
const currentFirst = <T,>(items: T[], current: (item: T) => boolean) => [...items.filter(current), ...items.filter((i) => !current(i))];

/**
 * The phone tab bar's Services page (decision 0058): each of the client's services with its
 * programs, the current one first and marked Current. Each heading links to the service's own page.
 */
export function ServicesPage() {
  const viewer = useViewer().data!;
  const services = ORDER.filter((s) => viewer.services.includes(s));
  const training = usePublishedPrograms();
  const nutrition = useNutritionPrograms(services.includes('nutrition') ? viewer.client?.id : undefined);

  return (
    <div className="grid gap-5">
      <Breadcrumb root="Home" current="Services" className="" />
      <PageHeader title="Services" subtitle="Your programs, and the services you can ask your coach to add." />
      {!services.length ? <p className="text-sm text-muted">You don’t have any services yet.</p> : null}
      {services.map((service) => {
        const id = `services-${service}`;
        const heading = (
          <SectionHeading id={id} icon={ICONS[service]} className="mb-3">
            <Link to={clientProgramPath(service)} className="group inline-flex min-h-11 items-center gap-2 hover:underline">
              {SERVICE_LABELS[service]}<span aria-hidden className="text-muted group-hover:text-text"><ArrowUpRightIcon /></span>
            </Link>
          </SectionHeading>
        );
        if (service === 'nutrition') {
          const live = nutrition.data?.filter((p) => !p.archived_at);
          const archived = nutrition.data?.filter((p) => p.archived_at) ?? [];
          const programs = live ? currentFirst(live, (p) => p.is_current) : undefined;
          return (
            <Panel key={service}>
              <section aria-labelledby={id} className="min-w-0">
                {heading}
                {nutrition.isPending ? <LoadingRegion label="Loading programs"><SkeletonRows count={1} leading="avatar" size="lg" /></LoadingRegion> : null}
                <Alert visible={!!nutrition.error} title="Could not load your programs">{nutritionError(nutrition.error)}</Alert>
                {programs && !programs.length ? <Empty /> : null}
                {programs?.length ? <ul className="divide-y divide-line">{programs.map((p) => <NutritionProgramRow key={p.id} program={p} />)}</ul> : null}
                {archived.length ? (
                  <details className="mt-3">
                    <DisclosureSummary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm font-medium text-muted hover:text-text [&::-webkit-details-marker]:hidden">
                      Archived programs<Badge size="sm">{archived.length}</Badge>
                    </DisclosureSummary>
                    <ul className="divide-y divide-line">{archived.map((p) => <NutritionProgramRow key={p.id} program={p} />)}</ul>
                  </details>
                ) : null}
              </section>
            </Panel>
          );
        }
        const programs = training.data ? currentFirst(training.data.filter((p) => p.service === service), (p) => p.isCurrent) : undefined;
        return (
          <Panel key={service}>
            <section aria-labelledby={id} className="min-w-0">
              {heading}
              {training.isPending ? <LoadingRegion label="Loading programs"><SkeletonRows count={1} leading="avatar" size="lg" /></LoadingRegion> : null}
              <Alert visible={!!training.error} title="Could not load your programs">{trainingErrorMessage(training.error)}</Alert>
              {programs && !programs.length ? <Empty /> : null}
              {programs?.length ? <ul className="divide-y divide-line">{programs.map((p) => <PublishedProgramRow key={p.programId} program={p} />)}</ul> : null}
              <ArchivedPrograms service={service} className="mt-3" />
            </section>
          </Panel>
        );
      })}
    </div>
  );
}

function Empty() {
  return <p className="text-sm text-muted">Your coach hasn’t published a program yet. It will appear here once they do.</p>;
}
