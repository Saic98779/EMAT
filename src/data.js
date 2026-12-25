// Labels for each workspace. `user` is a stand-in; the signed-in user comes
// from the login response.

export const ROLES = {
  gt: {
    key: 'gt',
    label: 'Field Manager',
    tag: 'FIELD',
    short: 'Field Manager',
    user: { name: 'Anita Desai', initials: 'AD', title: 'Field Manager', email: 'anita.gt@emat.in' },
  },
  sde: {
    key: 'sde',
    label: 'SIDBI SDE',
    tag: 'APPRAISAL',
    short: 'SIDBI SDE',
    user: { name: 'Rajesh Menon', initials: 'RM', title: 'SIDBI SDE · Appraisal', email: 'rajesh.sde@sidbi.in' },
  },
  bse: {
    key: 'bse',
    label: 'BSE · Field',
    tag: 'FIELD',
    short: 'BSE',
    user: { name: 'Ravi Kumar', initials: 'RK', title: 'BSE · Field Officer', email: 'ravi.bse@emat.in' },
  },
  ia: {
    key: 'ia',
    label: 'Industry Association',
    tag: 'IA',
    short: 'IA',
    user: { name: 'Lakshmi Iyer', initials: 'LI', title: 'Coimbatore Textile Mfrs. Assn.', email: 'nodal@ctma.org' },
  },
  mpa: {
    key: 'mpa',
    label: 'Manpower Agency',
    tag: 'MPA',
    short: 'MPA',
    user: { name: 'Ramesh Sharma', initials: 'RS', title: 'Manpower Agency · Salary Disbursement', email: 'mpa@sidbi.in' },
  },
  checker: {
    key: 'checker',
    label: 'SIDBI HO Checker',
    tag: 'CHECKER',
    short: 'HO Checker',
    user: { name: 'Meera Jain', initials: 'MJ', title: 'SIDBI HO · Content Approvals', email: 'checker@sidbi.in' },
  },
  admin: {
    key: 'admin',
    label: 'Administrator',
    tag: 'ADMIN',
    short: 'Admin',
    user: { name: 'Admin', initials: 'AD', title: 'Administrator · Users & Vendors', email: 'admin@emat.in' },
  },
}
