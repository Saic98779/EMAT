import { useEffect, useState } from 'react'
import { useNavigate, useLocation, Outlet } from 'react-router-dom'
import {
  Box, Drawer, AppBar, Toolbar, List, ListItem, ListItemButton, ListItemIcon,
  ListItemText, Typography, Avatar, Badge, IconButton, InputBase, Stack, Divider,
  Chip, Menu, MenuItem, useMediaQuery, Collapse,
} from '@mui/material'
import { alpha } from '@mui/material/styles'
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined'
import CalendarMonthOutlinedIcon from '@mui/icons-material/CalendarMonthOutlined'
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined'
import InboxOutlinedIcon from '@mui/icons-material/InboxOutlined'
import RouteOutlinedIcon from '@mui/icons-material/RouteOutlined'
import PersonAddAltOutlinedIcon from '@mui/icons-material/PersonAddAltOutlined'
import SearchIcon from '@mui/icons-material/Search'
import NotificationsNoneIcon from '@mui/icons-material/NotificationsNone'
import LogoutIcon from '@mui/icons-material/Logout'
import LockResetOutlinedIcon from '@mui/icons-material/LockResetOutlined'
import MenuIcon from '@mui/icons-material/Menu'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import CircleIcon from '@mui/icons-material/Circle'
import { useAuth } from '../auth'
import Logo from './Logo'
import sidbiLogo from '../assets/sidbi-logo.png'
import { useIAs, useAppraisals, useBseAttendanceManualRequestList } from '../queries'
import { unpackHoDecision } from '../apis/industryAssociationAppraisals'
import { DIA_MONITORING_FORMS } from '../pages/gt/diaMonitoring/schemas'

const DRAWER_WIDTH = 288

const ICONS = {
  home: HomeOutlinedIcon, doc: DescriptionOutlinedIcon, groups: GroupsOutlinedIcon,
  calendar: CalendarMonthOutlinedIcon, payments: PaymentsOutlinedIcon, inbox: InboxOutlinedIcon,
  route: RouteOutlinedIcon, personAdd: PersonAddAltOutlinedIcon,
}

// Per-role navigation. `meta` drives the top-bar overline/title per path.
export const NAV = {
  gt: [
    { icon: 'home', label: 'Dashboard', path: '/gt', overline: 'Overview', title: 'Dashboard' },
    { icon: 'doc', label: 'IA Onboarding', path: '/gt/ias', overline: 'Industry Association Onboarding', title: 'Industry Association Onboarding' },
    { icon: 'groups', label: 'BSE Team', path: '/gt/team', overline: 'Team', title: 'BSE team' },
    { icon: 'personAdd', label: 'BSE Onboarding', path: '/gt/team/candidate/new', overline: 'Team', title: 'Propose BSE Candidate' },
    { icon: 'inbox', label: 'Salary Requests', path: '/gt/salary-requests', badge: 1, overline: 'Disbursement', title: 'BSE Salary Requests' },
    { icon: 'calendar', label: 'Attendance', path: '/gt/attendance', overline: 'Field ops', title: 'Attendance' },
    // 2026-12-08 — "Disbursals" hidden from GT sidebar. The page is 100%
    // static mock data (src/data.js) with no backend integration. Route
    // still registered in App.jsx so bookmarks resolve, just not linked
    // from the nav.
    // { icon: 'payments', label: 'Disbursals', path: '/gt/disbursals', badge: 2, overline: 'Field ops', title: 'Disbursals' },
    { icon: 'doc', label: 'Disb.CAPEX', path: '/gt/capex', overline: 'Field ops', title: 'Disbursement Note Format for Reimbursement of CAPEX to IA — Field Verification' },
    { icon: 'doc', label: 'Disb.CB', path: '/gt/capacity-building', overline: 'Field ops', title: 'Disbursement Note Format for Capacity Building of IA members — Event Review' },
    { icon: 'doc', label: 'Action Plan', path: '/gt/action-plans', overline: 'Industry Association', title: 'Action Plan' },
    // Collapsible group — each Annexure XVI form shows up as a sub-item so
    // GT can jump straight to the form they need. Clicking the parent only
    // toggles the group; the parent has no landing page of its own, and
    // `/gt/dia-monitoring` without a slug redirects to the first form
    // (see App.jsx) to keep legacy bookmarks from 404-ing.
    { icon: 'inbox', label: 'DIA Monitoring', overline: 'DIA · Monitoring', title: 'DIA Monitoring (Annexure XVI)',
      groupPrefix: '/gt/dia-monitoring',
      children: DIA_MONITORING_FORMS.map((f) => ({
        label: f.title,
        path: `/gt/dia-monitoring/${f.slug}`,
        overline: 'DIA · Monitoring',
        title: f.title,
      })) },
    // Eligibility Matrix intentionally not in the sidebar — it's opened
    // as a read-only modal via the "View Eligibility Matrix" button inside
    // the In-Principle Approval form (see InPrincipleApproval.jsx). The
    // full-page /gt/eligibility/new route stays registered in App.jsx so
    // the eligibility form itself is still reachable for the first-time
    // assessment flow.
  ],
  sde: [
    { icon: 'home', label: 'Dashboard', path: '/sde', overline: 'Overview', title: 'Dashboard' },
    { icon: 'inbox', label: 'Approval Queue', path: '/sde/queue', overline: 'Approvals', title: 'Approval queue' },
    { icon: 'doc', label: 'Industry Associations', path: '/sde/ias', overline: 'Industry Associations', title: 'Industry Associations' },
    // Vendors removed from SIDBI SDE sidebar 2026-12-08 — vendor management
    // now lives on the Administrator workspace (/admin/vendors). Route still
    // registered in App.jsx for bookmarks + the existing SDE flows that
    // deep-link into a specific vendor.
    // { icon: 'personAdd', label: 'Vendors', path: '/sde/vendors', overline: 'Vendors', title: 'Vendor Management' },
    // Hidden 2026-12-08 — static mock data, no live backend. See GT entry above.
    // { icon: 'payments', label: 'Disbursals', path: '/sde/disbursals', overline: 'Field ops', title: 'Disbursals' },
    { icon: 'doc', label: 'CAPEX Approvals', path: '/sde/capex', overline: 'Approvals', title: 'CAPEX Approvals' },
    { icon: 'doc', label: 'Capacity Building', path: '/sde/capacity-building', overline: 'Approvals', title: 'Capacity Building Approvals' },
    { icon: 'doc', label: 'Action Plan', path: '/sde/action-plan', overline: 'Industry Association', title: 'Action Plan' },
  ],
  bse: [
    { icon: 'home', label: 'Dashboard', path: '/bse', overline: 'Overview', title: 'Dashboard' },
    { icon: 'route', label: 'My Field Visits', path: '/bse/visits', overline: 'Field ops', title: 'My field visits' },
    { icon: 'calendar', label: 'Attendance', path: '/bse/attendance', overline: 'Field ops', title: 'Attendance' },
    // Hidden 2026-12-08 — static mock data, no live backend. See GT entry above.
    // { icon: 'payments', label: 'Disbursals', path: '/bse/disbursals', overline: 'Field ops', title: 'Disbursals' },
    { icon: 'doc', label: 'Disb.CAPEX', path: '/bse/capex/new', overline: 'Disbursement', title: 'Disbursement Note Format for Reimbursement of CAPEX to IA' },
    { icon: 'doc', label: 'Disb.CB', path: '/bse/capacity-building/new', overline: 'Disbursement', title: 'Disbursement Note Format for Capacity Building of IA members' },
  ],
  // CLUSTER_EXPERT rides the SDE routes (same read paths) but its job is only
  // to review applications and leave comments — no approval queue, no
  // disbursals. Keyed separately from `sde` and selected by rawRole below.
  ce: [
    { icon: 'home', label: 'Dashboard', path: '/sde', overline: 'Overview', title: 'Cluster Expert' },
    { icon: 'doc', label: 'Applications', path: '/sde/ias', overline: 'Applications', title: 'Applications' },
  ],
  // SIDBI_HO_MAKER also rides the SDE route space. Its entire job is to
  // approve/reject (with remarks) Industry Associations the Cluster Expert
  // has already commented on — no IA appraisal editing, no disbursals, no
  // L1/L2 approval queue.
  ho: [
    { icon: 'home', label: 'Dashboard', path: '/sde', overline: 'Overview', title: 'SIDBI HO Maker' },
    { icon: 'doc', label: 'IA Approvals', path: '/sde/ia-approvals', overline: 'Approvals', title: 'IA Approvals' },
    { icon: 'groups', label: 'BSE Approvals', path: '/sde/bse-approvals', overline: 'Approvals', title: 'BSE Approvals' },
    // Content Approvals: HO Maker acts first on GT-PMU submissions.
    // Approving here forwards the record to HO Checker's queue for
    // final sign-off (per 2026-09-25 backend split into makerStatus +
    // checkerStatus). Rejecting / reverting stops the chain here.
    { icon: 'inbox', label: 'Content Approvals', path: '/sde/content-approvals', overline: 'Approvals', title: 'Content Approvals (HO Maker)' },
    { icon: 'payments', label: 'Vendor Disbursements', path: '/sde/vendor-disbursements', overline: 'Approvals', title: 'Vendor Disbursements' },
    { icon: 'doc', label: 'CAPEX Approvals', path: '/sde/capex-approvals', overline: 'Approvals', title: 'CAPEX Approvals' },
    { icon: 'doc', label: 'CB — IA Members', path: '/sde/capacity-building-approvals', overline: 'Approvals', title: 'Capacity Building (IA Members) Approvals' },
    { icon: 'doc', label: 'CB — IA Officials', path: '/sde/capacity-building-officials', overline: 'Approvals', title: 'Capacity Building (IA Officials) Approvals' },
  ],
  // SIDBI HO Checker — final L2 signer + DIA
  // content approvals. Rides both /sde/* and /checker route spaces.
  ho_checker: [
    { icon: 'doc', label: 'IA Approvals', path: '/sde/ia-approvals', overline: 'Approvals', title: 'IA Approvals' },
    { icon: 'doc', label: 'CAPEX Approvals', path: '/sde/capex-approvals', overline: 'Approvals', title: 'CAPEX Approvals' },
    { icon: 'payments', label: 'Vendor Disbursements', path: '/sde/vendor-disbursements', overline: 'Approvals', title: 'Vendor Disbursements' },
    { icon: 'doc', label: 'CB — IA Members', path: '/sde/capacity-building-approvals', overline: 'Approvals', title: 'Capacity Building (IA Members) Approvals' },
    { icon: 'doc', label: 'CB — IA Officials', path: '/sde/capacity-building-officials', overline: 'Approvals', title: 'Capacity Building (IA Officials) Approvals' },
    { icon: 'inbox', label: 'Content Approvals', path: '/checker', overline: 'Approvals', title: 'Content Approvals (HO Checker)' },
  ],
  // GT_PMU rides the /gt workspace but only sees the PMU review screens.
  pmu: [
    { icon: 'home', label: 'Dashboard', path: '/gt', overline: 'Overview', title: 'PMU' },
    { icon: 'inbox', label: 'BSE Onboarding', path: '/gt/pmu/queue', overline: 'Approvals', title: 'BSE Onboarding' },
    { icon: 'doc', label: 'Capacity Building', path: '/gt/pmu/capacity-building', overline: 'Approvals', title: 'Capacity Building (IA Officials) — Event Review' },
    { icon: 'doc', label: 'Action Plan', path: '/gt/action-plans', overline: 'Industry Association', title: 'Action Plan' },
    { icon: 'doc', label: '3C Info-Series', path: '/gt/pmu/list/dia-3c-info-series', overline: 'Content · DIA', title: 'DIA 3C Info-Series' },
    { icon: 'doc', label: 'Survey', path: '/gt/pmu/list/surveys', overline: 'Content · DIA', title: 'DIA Survey' },
    { icon: 'personAdd', label: 'BDSP Onboarding', path: '/gt/pmu/list/bdsp', overline: 'Content · DIA', title: 'BDSP Onboarding' },
    { icon: 'doc', label: 'E-learning Module', path: '/gt/pmu/list/elearning-module-content', overline: 'Content · DIA', title: 'E-learning Module' },
    { icon: 'personAdd', label: 'PBSP Onboarding', path: '/gt/pmu/list/bds-service-providers-onboarding', overline: 'Content · DIA', title: 'Panel BDS Provider (PBSP) Onboarding' },
    { icon: 'inbox', label: 'Bulk Broadcast', path: '/gt/pmu/list/bulk-broadcast', overline: 'Content · DIA', title: 'Bulk Broadcast' },
    { icon: 'groups', label: 'Discussion Forum', path: '/gt/pmu/list/discussion-forum', overline: 'Content · DIA', title: 'Discussion Forum' },
    { icon: 'doc', label: 'Latest Developments', path: '/gt/pmu/list/latest-developments', overline: 'Content · DIA', title: 'Latest Developments' },
    { icon: 'doc', label: 'Pop-Ups', path: '/gt/pmu/list/pop-ups', overline: 'Content · DIA', title: 'Pop-Ups' },
  ],
  ia: [
    { icon: 'home', label: 'Dashboard', path: '/ia', overline: 'Overview', title: 'Dashboard' },
    { icon: 'payments', label: 'Salary Requests', path: '/ia/requests', overline: 'Disbursement', title: 'BSE Salary Requests' },
  ],
  mpa: [
    { icon: 'payments', label: 'Raise Disbursement Note', path: '/mpa/disburse', overline: 'Disbursement', title: 'Salary Disbursement Request' },
    { icon: 'inbox', label: 'Disbursement Notes', path: '/mpa/disbursements', overline: 'Disbursement', title: 'My Disbursement Notes' },
    { icon: 'doc', label: 'Capacity Building', path: '/mpa/capacity-building/new', overline: 'Disbursement', title: 'Capacity Building of IA Officials' },
    { icon: 'groups', label: 'View My Resources', path: '/mpa/resources', overline: 'Resources', title: 'My Resources' },
    { icon: 'calendar', label: 'View Attendance', path: '/mpa/attendance', overline: 'Resources', title: 'Attendance of My Resources' },
    { icon: 'personAdd', label: 'Profile', path: '/mpa/profile', overline: 'Account', title: 'Vendor Profile' },
  ],
  // SIDBI HO Checker — DIA content approvals workspace.
  checker: [
    { icon: 'inbox', label: 'Content Approvals', path: '/checker', overline: 'Approvals', title: 'Content Approvals' },
  ],
  // Administrator — Users + Vendors management.
  admin: [
    { icon: 'personAdd', label: 'Users',   path: '/admin/users',   overline: 'Administration', title: 'User Management' },
    { icon: 'groups',    label: 'Vendors', path: '/admin/vendors', overline: 'Administration', title: 'Vendor Management' },
  ],
}

export default function AppLayout() {
  const { role, rawRole, roleInfo, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const isDesktop = useMediaQuery((t) => t.breakpoints.up('md'))
  const [mobileOpen, setMobileOpen] = useState(false)
  const [anchor, setAnchor] = useState(null)

  // Cluster experts, HO Maker, and HO Checker share the `sde` route
  // space but each gets their own trimmed nav. HO Checker also keeps
  // access to `/checker` for their DIA content review.
  const navKey =
    rawRole === 'CLUSTER_EXPERT' ? 'ce'
    : rawRole === 'SIDBI_HO_MAKER' ? 'ho'
    : rawRole === 'SIDBI_HO_CHECKER' ? 'ho_checker'
    : rawRole === 'GT_PMU' ? 'pmu'
    : role

  // Live sidebar badges — same query hooks other pages use, so caches are
  // shared and counts stay in sync when approvals happen anywhere.
  const badges = useLiveBadges(navKey)

  const nav = (NAV[navKey] || []).map((item) => {
    const live = badges[item.path]
    return live ? { ...item, badge: live } : item
  })
  // Longest-prefix match so detail routes keep their parent highlighted.
  // `flatNav` walks into collapsible groups so a child route still lights
  // up the parent (and top-bar meta still finds the matching title).
  const flatNav = nav.flatMap((n) => n.children ? [n, ...n.children] : [n])
  const active = [...flatNav].filter((n) => n.path)
    .sort((a, b) => b.path.length - a.path.length)
    .find((n) => location.pathname === n.path || location.pathname.startsWith(n.path + '/'))
  const meta = active || nav[0]

  const drawer = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Toolbar sx={{ gap: 1.25, minHeight: '72px !important', py: 1 }}>
        <Logo size={52} />
        <Box>
          <Typography fontWeight={800} fontSize="1.1rem" lineHeight={1} color="primary.dark">eMAT</Typography>
          <Typography variant="caption" color="text.secondary" sx={{ letterSpacing: '0.14em' }}>PORTAL</Typography>
        </Box>
      </Toolbar>
      <Divider />
      <Typography variant="overline" color="text.secondary" sx={{ px: 2, pt: 1.5 }}>
        {/* CE / HO Maker share the `sde` workspace, so ROLES[role].label would
            read "SIDBI SDE" — name the actual role instead. */}
        {rawRole === 'CLUSTER_EXPERT' ? 'Cluster Expert'
          : rawRole === 'SIDBI_HO_MAKER' ? 'SIDBI HO Maker'
          : rawRole === 'SIDBI_HO_CHECKER' ? 'SIDBI HO Checker'
          : rawRole === 'GT_PMU' ? 'PMU'
          : roleInfo?.label}
      </Typography>
      <List sx={{ px: 1, flexGrow: 1 }}>
        {nav.map((item) => (
          item.children
            ? <NavGroup
                key={item.label}
                item={item}
                activePath={active?.path}
                currentPath={location.pathname}
                onNavigate={(p) => { navigate(p); setMobileOpen(false) }}
              />
            : <NavItem
                key={item.path}
                item={item}
                selected={active?.path === item.path}
                onClick={() => { navigate(item.path); setMobileOpen(false) }}
              />
        ))}
      </List>
      <Divider />
      <Stack direction="row" alignItems="center" spacing={1.5} sx={{ p: 1.5 }}>
        <Avatar sx={{ bgcolor: 'primary.main', width: 36, height: 36, fontSize: '0.85rem' }}>{roleInfo?.user.initials}</Avatar>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography fontWeight={600} fontSize="0.9rem" noWrap>{roleInfo?.user.name}</Typography>
          <Typography variant="caption" color="text.secondary" noWrap>{roleInfo?.user.title}</Typography>
        </Box>
        <IconButton size="small" onClick={() => { logout(); navigate('/') }} title="Sign out"><LogoutIcon fontSize="small" /></IconButton>
      </Stack>
    </Box>
  )

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar
        position="fixed"
        color="inherit"
        elevation={1}
        sx={{ width: { md: `calc(100% - ${DRAWER_WIDTH}px)` }, ml: { md: `${DRAWER_WIDTH}px` } }}
      >
        <Toolbar sx={{ gap: 2 }}>
          {!isDesktop && <IconButton edge="start" onClick={() => setMobileOpen(true)}><MenuIcon /></IconButton>}
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="caption" color="text.secondary" lineHeight={1}>{meta?.overline}</Typography>
            <Typography variant="h6" lineHeight={1.2}>{meta?.title}</Typography>
          </Box>
          <Stack direction="row" alignItems="center" spacing={1}
            sx={{
              background: 'linear-gradient(180deg, #ffffff 0%, #eef2f9 100%)',
              border: '1px solid', borderColor: 'divider', borderRadius: 2,
              boxShadow: '0 1px 2px rgba(15,23,42,0.05)',
              px: 1.5, py: 0.75, width: { xs: 0, sm: 260 }, display: { xs: 'none', sm: 'flex' },
              transition: 'box-shadow .2s, border-color .2s',
              '&:focus-within': { borderColor: 'primary.main', boxShadow: (t) => `0 0 0 3px ${alpha(t.palette.primary.main, 0.15)}` },
            }}>
            <SearchIcon fontSize="small" color="disabled" />
            <InputBase placeholder="Search IAs, requests…" sx={{ fontSize: '0.9rem', flexGrow: 1 }} />
          </Stack>
          <Box
            component="img"
            src={sidbiLogo}
            alt="SIDBI"
            sx={{ height: 48, width: 'auto', objectFit: 'contain', display: { xs: 'none', md: 'block' } }}
          />
          <Divider orientation="vertical" flexItem sx={{ my: 0.75, display: { xs: 'none', md: 'block' } }} />
          <IconButton>
            <Badge badgeContent={role === 'bse' ? 3 : 4} color="error"><NotificationsNoneIcon /></Badge>
          </IconButton>
          <IconButton onClick={(e) => setAnchor(e.currentTarget)} sx={{ display: { xs: 'none', md: 'inline-flex' } }}>
            <Avatar sx={{ width: 32, height: 32, bgcolor: 'primary.main', fontSize: '0.8rem' }}>{roleInfo?.user.initials}</Avatar>
          </IconButton>
          <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
            <MenuItem disabled>{roleInfo?.user.email}</MenuItem>
            <Divider />
            <MenuItem onClick={() => { setAnchor(null); navigate('/account/change-password') }}>
              <LockResetOutlinedIcon fontSize="small" sx={{ mr: 1 }} />Change password
            </MenuItem>
            <MenuItem onClick={() => { logout(); navigate('/') }}><LogoutIcon fontSize="small" sx={{ mr: 1 }} />Sign out</MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>

      <Box component="nav" sx={{ width: { md: DRAWER_WIDTH }, flexShrink: { md: 0 } }}>
        <Drawer
          variant={isDesktop ? 'permanent' : 'temporary'}
          open={isDesktop ? true : mobileOpen}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{ '& .MuiDrawer-paper': { width: DRAWER_WIDTH, boxSizing: 'border-box' } }}
        >
          {drawer}
        </Drawer>
      </Box>

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          width: { md: `calc(100% - ${DRAWER_WIDTH}px)` },
          minWidth: 0,
          // App content sits on a clean white surface — cards + form
          // containers supply their own borders / elevation as needed.
          // Overrides the root Box's `background.default` gray for this
          // main column only (sidebar keeps its own chrome).
          bgcolor: '#fff',
        }}
      >
        <Toolbar />
        <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1280, mx: 'auto' }}>
          <Outlet />
        </Box>
      </Box>
    </Box>
  )
}

// Live badge counts, computed from cached query data. Only queries relevant
// to the current role fire (`enabled`), and every mutation that changes a
// list already invalidates the cache — so these counts stay in sync without
// any per-page wiring.
function useLiveBadges(role) {
  const isSde = role === 'sde'
  const isHo = role === 'ho'
  const isGt = role === 'gt'
  const iasQ = useIAs({ enabled: isSde || isHo })
  const apprsQ = useAppraisals({ enabled: isSde })
  // GT approves BSE manual-attendance requests. Backend has no "pending"
  // filter on the approval-status endpoint (Boolean-only), so we fetch
  // the full list and count `isApproved == null` client-side.
  const manualReqsQ = useBseAttendanceManualRequestList({ enabled: isGt })

  if (isSde) {
    const ias = iasQ.data || []
    const apprs = apprsQ.data || []
    const l1 = ias.filter((i) => (i.stage ?? 0) === 0).length
    const l2 = apprs.filter((a) => !a.approved).length
    return { '/sde/queue': l1 + l2 }
  }
  if (isHo) {
    // Awaiting HO decision = Cluster Expert has commented but HO hasn't
    // packed a decision into recommendationRemarks yet (see
    // unpackHoDecision — no dedicated backend field for this).
    const ias = iasQ.data || []
    const pending = ias.filter((i) =>
      !!String(i.appraisal?.clusterExpertComments || '').trim() && !unpackHoDecision(i.appraisal).decision)
    return { '/sde/ia-approvals': pending.length }
  }
  if (isGt) {
    const pending = (manualReqsQ.data || []).filter((r) => r?.isApproved == null).length
    return { '/gt/attendance': pending }
  }
  return {}
}

// Flat nav row — the old render loop extracted into a component so NavGroup
// can recurse into it for children.
function NavItem({ item, selected, onClick, dense = false }) {
  const Icon = ICONS[item.icon]
  return (
    <ListItem disablePadding sx={{ mb: 0.25 }}>
      <ListItemButton
        selected={selected}
        onClick={onClick}
        sx={{
          pl: dense ? 4.5 : undefined,
          '&.Mui-selected': { bgcolor: 'primary.light', color: 'primary.dark' },
          '&.Mui-selected:hover': { bgcolor: 'primary.light' },
        }}
      >
        <ListItemIcon sx={{ minWidth: dense ? 28 : 40, color: selected ? 'primary.dark' : 'text.secondary' }}>
          {dense
            ? <CircleIcon sx={{ fontSize: 6, color: selected ? 'primary.dark' : 'text.disabled' }} />
            : Icon ? <Icon fontSize="small" /> : null}
        </ListItemIcon>
        <ListItemText primary={item.label} primaryTypographyProps={{ fontWeight: selected ? 700 : 500, fontSize: dense ? '0.85rem' : '0.9rem' }} />
        {item.badge > 0 && <Chip label={item.badge} size="small" color={selected ? 'primary' : 'default'} />}
      </ListItemButton>
    </ListItem>
  )
}

// Collapsible nav group. Expanded state is auto-synced to the current route:
// if any child path matches the current URL the group opens itself so the
// user doesn't have to re-expand after a refresh. Clicking the parent row
// just toggles the group (no navigation) — individual children own the
// navigation.
function NavGroup({ item, activePath, currentPath, onNavigate }) {
  const Icon = ICONS[item.icon]
  const prefix = item.groupPrefix || ''
  const isActiveSection = prefix && (currentPath === prefix || currentPath.startsWith(prefix + '/'))
  const [open, setOpen] = useState(isActiveSection)
  useEffect(() => { if (isActiveSection) setOpen(true) }, [isActiveSection])

  return (
    <>
      <ListItem disablePadding sx={{ mb: 0.25 }}>
        <ListItemButton
          onClick={() => setOpen((o) => !o)}
          sx={{
            color: isActiveSection ? 'primary.dark' : undefined,
            bgcolor: isActiveSection && !open ? (t) => alpha(t.palette.primary.main, 0.08) : undefined,
          }}
        >
          <ListItemIcon sx={{ minWidth: 40, color: isActiveSection ? 'primary.dark' : 'text.secondary' }}>
            {Icon ? <Icon fontSize="small" /> : null}
          </ListItemIcon>
          <ListItemText primary={item.label} primaryTypographyProps={{ fontWeight: isActiveSection ? 700 : 500, fontSize: '0.9rem' }} />
          {open ? <ExpandMoreIcon fontSize="small" color="action" /> : <ChevronRightIcon fontSize="small" color="action" />}
        </ListItemButton>
      </ListItem>
      <Collapse in={open} timeout="auto" unmountOnExit>
        <List disablePadding sx={{ mb: 0.5 }}>
          {item.children.map((child) => (
            <NavItem
              key={child.path}
              item={child}
              selected={activePath === child.path}
              onClick={() => onNavigate(child.path)}
              dense
            />
          ))}
        </List>
      </Collapse>
    </>
  )
}
