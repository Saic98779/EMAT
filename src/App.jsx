import { Routes, Route, Navigate, useParams } from 'react-router-dom'
import { useAuth } from './auth'
import AppLayout from './components/AppLayout'
import Login from './pages/Login'
import ForgotPassword from './pages/auth/ForgotPassword'
import ChangePassword from './pages/auth/ChangePassword'

import GtDashboard from './pages/gt/GtDashboard'
import IndustryAssociations from './pages/gt/IndustryAssociations'
import CapexNote from './pages/gt/CapexNote'
import BseTeam from './pages/gt/BseTeam'
import BseSalary from './pages/gt/BseSalary'
import BseCandidate from './pages/gt/BseCandidate'
import BseCandidateDetail from './pages/gt/BseCandidateDetail'
import GtSalaryRequests from './pages/gt/GtSalaryRequests'
import Attendance from './pages/gt/Attendance'
import Disbursals from './pages/gt/Disbursals'

import SdeDashboard from './pages/sde/SdeDashboard'
import ApprovalQueue from './pages/sde/ApprovalQueue'
import Vendors from './pages/sde/Vendors'
import AdminUsers from './pages/admin/UsersManagement'

import BseDashboard from './pages/bse/BseDashboard'
import MyFieldVisits from './pages/bse/MyFieldVisits'
import BseAttendance from './pages/bse/BseAttendance'
import BseDisbursals from './pages/bse/BseDisbursals'
import RaiseDisbursal from './pages/bse/RaiseDisbursal'
import BseCapexReimbursement from './pages/bse/BseCapexReimbursement'
import BseCapacityBuilding from './pages/bse/BseCapacityBuilding'
import GtCapexReview from './pages/gt/GtCapexReview'
import GtCapacityBuildingReview from './pages/gt/GtCapacityBuildingReview'
import ActionPlan from './pages/gt/ActionPlan'
import ActionPlansList from './pages/gt/ActionPlansList'
import ActionPlanView from './pages/gt/ActionPlanView'
import DiaMonitoringForm from './pages/gt/diaMonitoring/DiaMonitoringForm'
import { DIA_MONITORING_FORMS } from './pages/gt/diaMonitoring/schemas'
import IaWorkspaceLayout, { WorkspaceIndexRedirect } from './components/workspace/IaWorkspaceLayout'
import {
  OverviewTab, EligibilityTab, RegistrationTab, SustainabilityTab,
  ActionPlanTab, AppraisalTab, DocumentsTab, ActivityTab,
} from './pages/gt/workspace/tabs'
import SdeCapexReview from './pages/sde/SdeCapexReview'
import HoCapexReview from './pages/ho/HoCapexReview'
import SdeCapacityBuildingReview from './pages/sde/SdeCapacityBuildingReview'

import IaDashboard from './pages/ia/IaDashboard'
import IaRequests from './pages/ia/IaRequests'
import IaSalaryRequest from './pages/ia/IaSalaryRequest'

import MpaRaiseDisbursement from './pages/mpa/MpaRaiseDisbursement'
import MpaMyResources from './pages/mpa/MyResources'
import MpaAttendance from './pages/mpa/MyResourcesAttendance'
import MpaProfile from './pages/mpa/Profile'
import MpaMyDisbursements from './pages/mpa/MyDisbursements'
import MpaCorrectDisbursement from './pages/mpa/MpaCorrectDisbursement'
import MpaCapacityBuildingOfficials from './pages/mpa/MpaCapacityBuildingOfficials'

import CheckerQueue from './pages/checker/CheckerQueue'
import CheckerReview from './pages/checker/CheckerReview'

import ClusterExpertDashboard from './pages/ce/ClusterExpertDashboard'

import HoMakerDashboard from './pages/ho/HoMakerDashboard'
import HoIaApprovals from './pages/ho/HoIaApprovals'
import HoIaReview from './pages/ho/HoIaReview'
import HoDisbursementApprovals from './pages/ho/HoDisbursementApprovals'
import HoDisbursementReview from './pages/ho/HoDisbursementReview'
import HoBseApprovals from './pages/ho/HoBseApprovals'
import HoBseReview from './pages/ho/HoBseReview'
import HoCapacityBuildingReview from './pages/ho/HoCapacityBuildingReview'
import HoCapacityBuildingMembersReview from './pages/ho/HoCapacityBuildingMembersReview'

import PmuDashboard from './pages/pmu/PmuDashboard'
import PmuQueue from './pages/pmu/PmuQueue'
import PmuReview from './pages/pmu/PmuReview'
import PmuCapacityBuildingReview from './pages/pmu/PmuCapacityBuildingReview'
import Dia3cInfoSeries from './pages/pmu/Dia3cInfoSeries'
import DiaSurvey from './pages/pmu/DiaSurvey'
import DiaBdspOnboarding from './pages/pmu/DiaBdspOnboarding'
import DiaElearningModule from './pages/pmu/DiaElearningModule'
import DiaPbspOnboarding from './pages/pmu/DiaPbspOnboarding'
import DiaBulkBroadcast from './pages/pmu/DiaBulkBroadcast'
import DiaDiscussionForum from './pages/pmu/DiaDiscussionForum'
import DiaLatestDevelopments from './pages/pmu/DiaLatestDevelopments'
import DiaPopUps from './pages/pmu/DiaPopUps'
import PmuSubmissionView from './pages/pmu/PmuSubmissionView'
import PmuResubmit from './pages/pmu/PmuResubmit'
import ContentTypeList from './pages/pmu/ContentTypeList'

function Protected({ role, children }) {
  const { role: current } = useAuth()
  if (!current) return <Navigate to="/" replace />
  // `role` accepts either a single role string OR an array of allowed
  // roles. Kept backward-compatible: existing single-string call sites
  // (Object.is + array check) keep working unchanged.
  if (role) {
    const allowed = Array.isArray(role) ? role : [role]
    if (!allowed.includes(current)) return <Navigate to={`/${current}`} replace />
  }
  return children
}

// `/sde` is shared by the SIDBI appraisal chain, cluster experts, and SIDBI HO
// Makers — each of the latter two gets its own review-only landing page
// instead of the appraisal/disbursal dashboard.
function SdeHome() {
  const { rawRole } = useAuth()
  if (rawRole === 'CLUSTER_EXPERT') return <ClusterExpertDashboard />
  if (rawRole === 'SIDBI_HO_MAKER') return <HoMakerDashboard />
  if (rawRole === 'SIDBI_HO_CHECKER') return <Navigate to="/sde/ia-approvals" replace />
  return <SdeDashboard />
}

// `/gt` is shared by GT Field Team + GT PMU. Field Team lands on the usual
// GT dashboard; PMU gets a review-only landing page instead.
function GtHome() {
  const { rawRole } = useAuth()
  if (rawRole === 'GT_PMU') return <PmuDashboard />
  return <GtDashboard />
}

// Cluster experts and SIDBI HO Makers share the /sde/* route space; GT Field
// Team and GT PMU share /gt/*. Wraps screens that carry decisions outside a
// role's remit so a hand-typed URL can't hand out powers the sidebar never
// offered. `to` is the fallback landing page for the workspace this guard
// lives in (defaults to /sde for backward-compat).
function DenyRawRoles({ roles, to = '/sde', children }) {
  const { rawRole } = useAuth()
  if (roles.includes(rawRole)) return <Navigate to={to} replace />
  return children
}

// Redirects the deprecated per-stage GT routes into their new IA-workspace
// tab. Keeps deep links + old-page navigation working while the tabs
// migrate one by one — only ported stages get redirected, everything else
// keeps hitting the legacy page. If `tab` is null, we route to the bare
// `/workspace` which triggers the workflow-aware index redirect (lands
// the user on their next actionable stage, not a stale default).
function GtLegacyToWorkspace({ tab = null }) {
  const { id } = useParams()
  const suffix = tab ? `/${tab}` : ''
  return <Navigate to={`/gt/ias/${id}/workspace${suffix}`} replace />
}

// Same idea for the SDE workspace — legacy per-stage routes now redirect
// into the shared IA workspace shell, which is role-aware and picks up
// /sde/… as its basePath automatically.
function SdeLegacyToWorkspace({ tab = null }) {
  const { id } = useParams()
  const suffix = tab ? `/${tab}` : ''
  return <Navigate to={`/sde/ias/${id}/workspace${suffix}`} replace />
}

export default function App() {
  const { role } = useAuth()

  return (
    <Routes>
      <Route path="/" element={role ? <Navigate to={`/${role}`} replace /> : <Login />} />
      {/* Public reset-password flow — email → OTP → new password. Stays
          accessible even when the user is logged in so an admin can hand
          the URL to a stuck colleague. */}
      <Route path="/forgot-password" element={<ForgotPassword />} />
      {/* Authenticated change-password screen — wrapped in Protected
          because it uses the session email as the account identifier. */}
      <Route element={<Protected><AppLayout /></Protected>}>
        <Route path="/account/change-password" element={<ChangePassword />} />
      </Route>

      {/* GT — field team + PMU share this workspace. GT_PMU only reaches the
          PMU screens; GT_FIELD_TEAM never sees the PMU queue. Guards default
          `to` to /gt so redirects land inside this workspace. */}
      <Route element={<Protected role="gt"><AppLayout /></Protected>}>
        <Route path="/gt" element={<GtHome />} />
        <Route path="/gt/ias" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><IndustryAssociations /></DenyRawRoles>} />
        {/* Legacy "new IA" entry → workspace draft mode. Deep links and
            older bookmarks now land on the new Eligibility Matrix tab. */}
        <Route path="/gt/ias/new" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><Navigate to="/gt/ias/new/workspace/eligibility" replace /></DenyRawRoles>} />
        {/* Legacy per-stage L1 route → redirect into the workspace's L1 tab.
            Keeps deep links + existing button handlers working while the
            new tab renders instead of the old full-page form. */}
        <Route path="/gt/ias/:id/in-principle" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><GtLegacyToWorkspace tab="l1" /></DenyRawRoles>} />
        {/* Legacy stage routes → workspace tab equivalents. Everything on
            the GT side now flows through the IA workspace shell; the old
            per-stage full-page components are only kept as fallback for
            the SDE workspace until it's ported too. */}
        <Route path="/gt/ias/:id/sustainability" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><GtLegacyToWorkspace tab="sustainability" /></DenyRawRoles>} />
        <Route path="/gt/ias/:id/appraisal" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><GtLegacyToWorkspace tab="appraisal" /></DenyRawRoles>} />
        <Route path="/gt/ias/:id/capex" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><CapexNote /></DenyRawRoles>} />
        {/* Legacy detail route → workspace overview. */}
        <Route path="/gt/ias/:id" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><GtLegacyToWorkspace /></DenyRawRoles>} />
        <Route path="/gt/team" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><BseTeam /></DenyRawRoles>} />
        <Route path="/gt/team/salary" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><BseSalary /></DenyRawRoles>} />
        <Route path="/gt/team/candidate/new" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><BseCandidate /></DenyRawRoles>} />
        <Route path="/gt/team/:uuid" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><BseCandidateDetail /></DenyRawRoles>} />
        <Route path="/gt/salary-requests" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><GtSalaryRequests /></DenyRawRoles>} />
        <Route path="/gt/attendance" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><Attendance /></DenyRawRoles>} />
        <Route path="/gt/disbursals" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><Disbursals /></DenyRawRoles>} />
        <Route path="/gt/capex" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><GtCapexReview /></DenyRawRoles>} />
        <Route path="/gt/capacity-building" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><GtCapacityBuildingReview /></DenyRawRoles>} />
        <Route path="/gt/action-plan" element={<ActionPlan />} />
        <Route path="/gt/action-plans" element={<ActionPlansList />} />
        <Route path="/gt/action-plans/:id" element={<ActionPlanView />} />
        {/* DIA Monitoring (Annexure XVI) — GT Field Team data-entry forms for
            the six "-P" sheets. There's no landing page: the parent sidebar
            row only toggles the group. A bare /gt/dia-monitoring hit lands
            on the first form so old bookmarks keep working. GT_PMU rides
            the same /gt workspace but has its own queue, so this screen
            stays off their nav even though the route is open. */}
        <Route path="/gt/dia-monitoring" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><Navigate to={`/gt/dia-monitoring/${DIA_MONITORING_FORMS[0].slug}`} replace /></DenyRawRoles>} />
        <Route path="/gt/dia-monitoring/:form" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><DiaMonitoringForm /></DenyRawRoles>} />
        {/* Legacy standalone Eligibility Matrix → workspace draft mode. */}
        <Route path="/gt/eligibility/new" element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><Navigate to="/gt/ias/new/workspace/eligibility" replace /></DenyRawRoles>} />
        {/* IA Workspace — the new anchor pattern. Every stage of an IA
            (Eligibility, L1, Sustainability, Appraisal…) lives as a tab
            inside this shell so users navigate context, not disconnected
            pages. `id === 'new'` runs the shell in draft mode for the
            initial Eligibility Matrix creation. */}
        <Route
          path="/gt/ias/:id/workspace"
          element={<DenyRawRoles roles={['GT_PMU']} to="/gt"><IaWorkspaceLayout /></DenyRawRoles>}
        >
          <Route index element={<WorkspaceIndexRedirect />} />
          <Route path="overview" element={<OverviewTab />} />
          <Route path="eligibility" element={<EligibilityTab />} />
          <Route path="l1" element={<RegistrationTab />} />
          <Route path="sustainability" element={<SustainabilityTab />} />
          <Route path="action-plan" element={<ActionPlanTab />} />
          <Route path="appraisal" element={<AppraisalTab />} />
          <Route path="documents" element={<DocumentsTab />} />
          <Route path="activity" element={<ActivityTab />} />
        </Route>
        <Route path="/gt/pmu/queue" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><PmuQueue /></DenyRawRoles>} />
        <Route path="/gt/pmu/3c-info-series" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><Dia3cInfoSeries /></DenyRawRoles>} />
        <Route path="/gt/pmu/survey" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><DiaSurvey /></DenyRawRoles>} />
        <Route path="/gt/pmu/bdsp" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><DiaBdspOnboarding /></DenyRawRoles>} />
        <Route path="/gt/pmu/e-learning" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><DiaElearningModule /></DenyRawRoles>} />
        <Route path="/gt/pmu/pbsp" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><DiaPbspOnboarding /></DenyRawRoles>} />
        <Route path="/gt/pmu/broadcast" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><DiaBulkBroadcast /></DenyRawRoles>} />
        <Route path="/gt/pmu/discussion" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><DiaDiscussionForum /></DenyRawRoles>} />
        <Route path="/gt/pmu/latest-developments" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><DiaLatestDevelopments /></DenyRawRoles>} />
        <Route path="/gt/pmu/pop-ups" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><DiaPopUps /></DenyRawRoles>} />
        <Route path="/gt/pmu/list/:type" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><ContentTypeList /></DenyRawRoles>} />
        <Route path="/gt/pmu/list/:type/:id" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><PmuSubmissionView /></DenyRawRoles>} />
        <Route path="/gt/pmu/list/:type/:id/edit" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><PmuResubmit /></DenyRawRoles>} />
        <Route path="/gt/pmu/:uuid" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><PmuReview /></DenyRawRoles>} />
        <Route path="/gt/pmu/capacity-building" element={<DenyRawRoles roles={['GT_FIELD_TEAM']} to="/gt"><PmuCapacityBuildingReview /></DenyRawRoles>} />
      </Route>

      {/* SDE — SIDBI appraisal. HO Checker also enters the SDE workspace
          for L2 sign-off + panel-letter upload; they keep their own
          /checker route too. */}
      <Route element={<Protected role={['sde', 'checker']}><AppLayout /></Protected>}>
        <Route path="/sde" element={<SdeHome />} />
        <Route path="/sde/queue" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_HO_MAKER']}><ApprovalQueue /></DenyRawRoles>} />
        <Route path="/sde/ias" element={<DenyRawRoles roles={['SIDBI_HO_MAKER']}><IndustryAssociations basePath="/sde/ias" /></DenyRawRoles>} />
        {/* SDE-initiated In-Principle. Same form; the component chains a
            PATCH /approve after POST so the record is auto-approved
            (workflow: SDE-initiated → no separate SDE review step). */}
        {/* SDE workspace — reuses the same IaWorkspaceLayout as GT. The
            layout reads the URL's basePath (/sde vs /gt) and shows role-
            appropriate affordances (decision buttons for SDE / CE / HO
            Maker viewers) on the stage-cards grid. HO Maker used to be
            denied here and routed to a standalone HoIaReview page; that
            page only showed the decision form with no context, so HO
            couldn't see the L1 / Sustainability / Action Plan / L2 data
            they were about to approve. Opening the workspace to HO gives
            them the full read-only trail plus the L2 decision bar. */}
        <Route
          path="/sde/ias/:id/workspace"
          element={<IaWorkspaceLayout />}
        >
          <Route index element={<WorkspaceIndexRedirect />} />
          <Route path="overview" element={<OverviewTab />} />
          <Route path="eligibility" element={<EligibilityTab />} />
          <Route path="l1" element={<RegistrationTab />} />
          <Route path="sustainability" element={<SustainabilityTab />} />
          <Route path="action-plan" element={<ActionPlanTab />} />
          <Route path="appraisal" element={<AppraisalTab />} />
          <Route path="documents" element={<DocumentsTab />} />
          <Route path="activity" element={<ActivityTab />} />
        </Route>
        {/* Legacy per-stage / detail routes → workspace equivalents. */}
        <Route path="/sde/ias/new" element={<DenyRawRoles roles={['SIDBI_HO_MAKER', 'CLUSTER_EXPERT']}><Navigate to="/sde/ias/new/workspace/eligibility" replace /></DenyRawRoles>} />
        <Route path="/sde/eligibility/new" element={<DenyRawRoles roles={['SIDBI_HO_MAKER', 'CLUSTER_EXPERT']}><Navigate to="/sde/ias/new/workspace/eligibility" replace /></DenyRawRoles>} />
        <Route path="/sde/ias/:id/in-principle" element={<DenyRawRoles roles={['SIDBI_HO_MAKER', 'CLUSTER_EXPERT']}><SdeLegacyToWorkspace tab="l1" /></DenyRawRoles>} />
        <Route path="/sde/ias/:id" element={<DenyRawRoles roles={['SIDBI_HO_MAKER']}><SdeLegacyToWorkspace /></DenyRawRoles>} />
        <Route path="/sde/ias/:id/edit" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_HO_MAKER']}><SdeLegacyToWorkspace tab="l1" /></DenyRawRoles>} />
        <Route path="/sde/ias/:id/sustainability" element={<DenyRawRoles roles={['SIDBI_HO_MAKER']}><SdeLegacyToWorkspace tab="sustainability" /></DenyRawRoles>} />
        <Route path="/sde/ias/:id/appraisal" element={<DenyRawRoles roles={['SIDBI_HO_MAKER']}><SdeLegacyToWorkspace tab="appraisal" /></DenyRawRoles>} />
        <Route path="/sde/disbursals" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_HO_MAKER']}><Disbursals role="sde" /></DenyRawRoles>} />
        <Route path="/sde/team/:uuid" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_HO_MAKER']}><BseCandidateDetail backPath="/sde/queue" backLabel="Approval Queue" /></DenyRawRoles>} />
        <Route path="/sde/ia-approvals" element={<DenyRawRoles roles={['CLUSTER_EXPERT']}><HoIaApprovals /></DenyRawRoles>} />
        <Route path="/sde/ias/:id/ho-review" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_SDE']}><HoIaReview /></DenyRawRoles>} />
        <Route path="/sde/bse-approvals" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_SDE', 'SIDBI_HO_CHECKER']}><HoBseApprovals /></DenyRawRoles>} />
        <Route path="/sde/vendors" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_HO_MAKER']}><Vendors /></DenyRawRoles>} />
        <Route path="/sde/vendor-disbursements" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_SDE']}><HoDisbursementApprovals /></DenyRawRoles>} />
        <Route path="/sde/vendor-disbursements/:id" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_SDE']}><HoDisbursementReview /></DenyRawRoles>} />
        <Route path="/sde/capex" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_HO_MAKER', 'SIDBI_HO_CHECKER']}><SdeCapexReview /></DenyRawRoles>} />
        <Route path="/sde/capex-approvals" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_SDE']}><HoCapexReview /></DenyRawRoles>} />
        <Route path="/sde/capacity-building" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_HO_MAKER', 'SIDBI_HO_CHECKER']}><SdeCapacityBuildingReview /></DenyRawRoles>} />
        <Route path="/sde/capacity-building-approvals" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_SDE']}><HoCapacityBuildingMembersReview /></DenyRawRoles>} />
        <Route path="/sde/capacity-building-officials" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_SDE']}><HoCapacityBuildingReview /></DenyRawRoles>} />
        <Route path="/sde/action-plan" element={<DenyRawRoles roles={['CLUSTER_EXPERT']}><ActionPlan /></DenyRawRoles>} />
        <Route path="/sde/bse/:uuid/ho-review" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_SDE', 'SIDBI_HO_CHECKER']}><HoBseReview /></DenyRawRoles>} />
        {/* UAT 2026-12-17 — HO Checker's panel-letter step was dropped; HO Maker
            attaches the MoM on the BSE review page. Old links land on IA
            Approvals. */}
        <Route path="/sde/panel-submissions/*" element={<Navigate to="/sde/ia-approvals" replace />} />
        {/* HO Maker's Content Approvals — reuses the same CheckerQueue
            / CheckerReview shells with mode="maker" so the write-side
            targets makerStatus instead of checkerStatus, and the
            pending filter shows records where nobody has decided yet.
            Gated to SIDBI_HO_MAKER only — SDE / Cluster Expert don't
            handle DIA content approvals. */}
        <Route path="/sde/content-approvals" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_SDE']}><CheckerQueue mode="maker" /></DenyRawRoles>} />
        <Route path="/sde/content-approvals/:type/:id" element={<DenyRawRoles roles={['CLUSTER_EXPERT', 'SIDBI_SDE']}><CheckerReview mode="maker" backTo="/sde/content-approvals" backLabel="Approval queue" title="Review submission" overline="Content Approvals" /></DenyRawRoles>} />
      </Route>

      {/* BSE — field officer */}
      <Route element={<Protected role="bse"><AppLayout /></Protected>}>
        <Route path="/bse" element={<BseDashboard />} />
        <Route path="/bse/visits" element={<MyFieldVisits />} />
        <Route path="/bse/attendance" element={<BseAttendance />} />
        <Route path="/bse/disbursals" element={<BseDisbursals />} />
        <Route path="/bse/disbursals/new" element={<RaiseDisbursal />} />
        <Route path="/bse/capex/new" element={<BseCapexReimbursement />} />
        <Route path="/bse/capacity-building/new" element={<BseCapacityBuilding />} />
      </Route>

      {/* IA — Industry Association */}
      <Route element={<Protected role="ia"><AppLayout /></Protected>}>
        <Route path="/ia" element={<IaDashboard />} />
        <Route path="/ia/requests" element={<IaRequests />} />
        <Route path="/ia/requests/new" element={<IaSalaryRequest />} />
      </Route>

      {/* Manpower Agency — Vendor / Consultancy workspace. `/mpa` lands on
          the disburse page (the primary action); the standalone dashboard is
          no longer part of the sidebar. */}
      <Route element={<Protected role="mpa"><AppLayout /></Protected>}>
        <Route path="/mpa" element={<Navigate to="/mpa/disburse" replace />} />
        <Route path="/mpa/disburse" element={<MpaRaiseDisbursement />} />
        <Route path="/mpa/disbursements" element={<MpaMyDisbursements />} />
        <Route path="/mpa/disbursements/:id/correct" element={<MpaCorrectDisbursement />} />
        <Route path="/mpa/capacity-building/new" element={<MpaCapacityBuildingOfficials />} />
        <Route path="/mpa/resources" element={<MpaMyResources />} />
        <Route path="/mpa/attendance" element={<MpaAttendance />} />
        <Route path="/mpa/profile" element={<MpaProfile />} />
      </Route>

      {/* SIDBI HO Checker — DIA content approvals workspace. Tabbed queue
          at /checker, review detail at /checker/:type/:id. */}
      <Route element={<Protected role="checker"><AppLayout /></Protected>}>
        <Route path="/checker" element={<CheckerQueue />} />
        <Route path="/checker/:type/:id" element={<CheckerReview />} />
      </Route>

      {/* Administrator — Users + Vendors management workspace. Bare /admin
          lands on Users (the primary admin task). Vendor CRUD reuses the
          SDE Vendors page since the functionality is identical. */}
      <Route element={<Protected role="admin"><AppLayout /></Protected>}>
        <Route path="/admin" element={<Navigate to="/admin/users" replace />} />
        <Route path="/admin/users" element={<AdminUsers />} />
        <Route path="/admin/vendors" element={<Vendors />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
