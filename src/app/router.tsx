import { createBrowserRouter, Navigate } from 'react-router';
import { StaffPage } from '@/features/staff/StaffPage';
import { BillingHistoryPage } from '@/features/billing/BillingHistoryPage';
import { BillingPage } from '@/features/billing/BillingPage';
import { ClientBillingPage } from '@/features/billing/ClientBillingScreens';
import { PersonalTrainingPage } from '@/features/personalTraining/PersonalTrainingPage';
import { ProfileSettingsPage } from '@/features/profile/ProfileSettingsPage';
import { ClientMeetingsPage } from '@/features/scheduling/ClientMeetingsPage';
import { MeetingsPage } from '@/features/scheduling/MeetingsPage';
import { MeetingHistoryPage } from '@/features/scheduling/MeetingHistoryPage';
import { NutritionPage } from '@/features/nutrition/NutritionPages';
import { ProgressPage } from '@/features/progress/ProgressPage';
import { NutritionProgramPage } from '@/features/nutrition/NutritionProgramPage';
import { AuthCallbackPage, ForgotPasswordPage, SignInPage } from '@/features/auth/AuthPages';
import { ClientActivityPage, ReviewsPage } from '@/features/activity/ActivityViews';
import { ClientDetailPage } from '@/features/clients/ClientDetailPage';
import { ClientsPage } from '@/features/clients/ClientsPage';
import { ProgramEditorPage, SessionWindowPage } from '@/features/programs/ProgramEditorPage';
import { TemplatesPage } from '@/features/templates/TemplatesPage';
import { TemplateEditorPage } from '@/features/templates/TemplateEditorPage';
import { ClientProgramsPage } from '@/features/programs/ClientProgramsPage';
import { ImportReviewPage } from '@/features/imports/ImportReviewPage';
import { MesocyclePage } from '@/features/training/MesocyclePage';
import { ClientHomePage } from '@/features/home/ClientPages';
import { ServicesPage } from '@/features/home/ServicesPage';
import { CoachTrainingLogPage, LegacyTrainingRedirect, TrainingProgramPage } from '@/features/training/TrainingPages';
import { UseNoticePage } from '@/components/LegalFooter';
import { USE_NOTICE_PATH } from '@/lib/legal';
import { HomeRedirect, RequireAdmin, RequireClient, RequireSignedIn, RequireStaff } from './guards';
import { ClientLayout, CoachLayout, sectionRoute, wideRoute } from './layouts';

export const router = createBrowserRouter([
  { path: '/sign-in', element: <SignInPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },
  { path: USE_NOTICE_PATH, element: <UseNoticePage /> },
  {
    element: <RequireSignedIn />,
    children: [
      { index: true, element: <HomeRedirect /> },
      {
        element: <RequireClient />,
        children: [
          {
            element: <ClientLayout />,
            children: [
              { path: '/home', element: <ClientHomePage /> },
              { path: '/profile', element: <ProfileSettingsPage /> },
              { path: '/billing', element: <ClientBillingPage /> },
              { path: '/meetings', element: <ClientMeetingsPage /> },
              { path: '/services', element: <ServicesPage /> },
              {
                element: <RequireClient section="mesocycle" />,
                children: [
                  { path: '/mesocycle', element: <MesocyclePage /> },
                  { path: '/mesocycle/:programId', element: <TrainingProgramPage service="mesocycle" /> },
                ],
              },
              {
                element: <RequireClient section="personalTraining" />,
                children: [
                  { path: '/personal-training', element: <PersonalTrainingPage /> },
                  { path: '/personal-training/:programId', element: <TrainingProgramPage service="personal_training" /> },
                ],
              },
              { path: '/training', element: <LegacyTrainingRedirect /> },
              { path: '/training/:programId', element: <LegacyTrainingRedirect /> },
              {
                element: <RequireClient section="nutrition" />,
                children: [{ path: '/nutrition', element: <NutritionPage /> }, { path: '/nutrition/:programId', element: <NutritionProgramPage /> }],
              },
              {
                element: <RequireClient section="progress" />,
                children: [{ path: '/progress', element: <ProgressPage /> }],
              },
            ],
          },
        ],
      },
      {
        element: <RequireStaff />,
        children: [
          // Session view in its own small window, without the coach sidebar (decision 0072).
          { path: '/coach/clients/:clientId/programs/:programId/session', element: <SessionWindowPage /> },
          {
            element: <CoachLayout />,
            children: [
              { path: '/coach', element: <Navigate to="/coach/clients" replace /> },
              { path: '/coach/clients', element: <ClientsPage />, handle: wideRoute },
              { path: '/coach/profile', element: <ProfileSettingsPage /> },
              { path: '/coach/clients/:clientId', element: <ClientDetailPage /> },
              { path: '/coach/clients/:clientId/activity', element: <ClientActivityPage /> },
              { path: '/coach/clients/:clientId/meetings', element: <MeetingHistoryPage /> },
              { path: '/coach/clients/:clientId/billing', element: <BillingHistoryPage /> },
              { path: '/coach/clients/:clientId/nutrition', element: <NutritionPage coach /> },
              { path: '/coach/clients/:clientId/nutrition/:programId', element: <NutritionProgramPage coach /> },
              { path: '/coach/clients/:clientId/nutrition/:programId/log', element: <NutritionProgramPage coach published /> },
              { path: '/coach/clients/:clientId/programs', element: <ClientProgramsPage /> },
              { path: '/coach/clients/:clientId/imports/:batchId', element: <ImportReviewPage />, handle: wideRoute },
              { path: '/coach/clients/:clientId/programs/:programId', element: <ProgramEditorPage />, handle: wideRoute },
              { path: '/coach/clients/:clientId/programs/:programId/log', element: <CoachTrainingLogPage /> },
              { path: '/coach/templates', element: <TemplatesPage /> },
              { path: '/coach/templates/:templateId', element: <TemplateEditorPage />, handle: wideRoute },
              { path: '/coach/reviews', element: <ReviewsPage />, handle: wideRoute },
              { path: '/coach/meetings', element: <MeetingsPage />, handle: wideRoute },
              { path: '/coach/billing', element: <BillingPage />, handle: wideRoute },
              { element: <RequireAdmin />, children: [{ path: '/coach/staff', element: <StaffPage /> }] },
              // Help loads on first visit, with its pages split further (decision 0057). One section, so
              // the topic list stays in place while pages change.
              {
                path: '/coach/help',
                handle: sectionRoute('help'),
                lazy: async () => ({ Component: (await import('@/features/help/HelpPages')).HelpLayout }),
                children: [
                  { index: true, lazy: async () => ({ Component: (await import('@/features/help/HelpPages')).HelpIndexPage }) },
                  { path: ':slug', lazy: async () => ({ Component: (await import('@/features/help/HelpPages')).HelpArticlePage }) },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
]);
