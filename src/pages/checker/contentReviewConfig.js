// Checker review — per-content-type metadata.
//
// Keeps the review UI declarative: the queue page reads `label`, `overline`,
// and `columns` for its tabs; the review detail page reads `sections` +
// `fields` to render the record as read-only cards.
//
// Fields:
//   key       — property name on the response DTO
//   label     — human-facing label
//   type      — 'text' (default) | 'date' | 'datetime' | 'multiline' | 'chips'
//               | 'money' | 'link' | 'number'
//   hide      — when true, don't render this field even if the DTO has it
//   full      — when true, take the whole 12-col row (multiline defaults to full)

const AUDIT_FIELDS = [
  { key: 'createdBy',  label: 'Submitted By' },
  { key: 'createdAt',  label: 'Submitted On', type: 'datetime' },
  { key: 'updatedBy',  label: 'Last Updated By' },
  { key: 'updatedAt',  label: 'Last Updated On', type: 'datetime' },
  { key: 'approvedDate', label: 'Approved On', type: 'date' },
]

const audit = () => ({ title: 'Audit', fields: AUDIT_FIELDS })

export const CONTENT_REVIEW_TYPES = {
  'dia-3c-info-series': {
    label:    '3C Info-Series',
    overline: 'DIA · 3C Info-Series',
    createRoute: '/gt/pmu/3c-info-series',
    detailRoute: (id) => `/checker/dia-3c-info-series/${id}`,
    columns: [
      { key: 'topic',       label: 'Topic' },
      { key: 'chapterNo',   label: 'Chapter' },
      { key: 'subjectLine', label: 'Subject' },
    ],
    sections: [
      {
        title: 'Overview',
        fields: [
          { key: 'topic',       label: 'Topic' },
          { key: 'chapterNo',   label: 'Chapter No.' },
          { key: 'subjectLine', label: 'Subject Line' },
          { key: 'proposedPublishDate', label: 'Proposed Publish Date', type: 'date' },
          { key: 'bulkMessaging', label: 'Bulk Messaging', type: 'chips' },
        ],
      },
      {
        title: 'Content',
        fields: [
          { key: 'relevanceOfTopic', label: 'Relevance of the Topic', type: 'multiline' },
          { key: 'briefOfContent',   label: 'Brief of the Content',   type: 'multiline' },
          { key: 'mainContent',      label: 'Main Content',           type: 'multiline' },
          { key: 'attachment',       label: 'Attachment',             type: 'link' },
        ],
      },
      audit(),
    ],
  },

  'elearning-module-content': {
    label:    'E-learning Module',
    overline: 'DIA · E-learning Module',
    createRoute: '/gt/pmu/e-learning',
    detailRoute: (id) => `/checker/elearning-module-content/${id}`,
    columns: [
      { key: 'topic',      label: 'Topic' },
      { key: 'moduleName', label: 'Module' },
      { key: 'placementOfModule', label: 'Placement' },
    ],
    sections: [
      {
        title: 'Overview',
        fields: [
          { key: 'topic',            label: 'Topic' },
          { key: 'moduleName',       label: 'Module Name' },
          { key: 'placementOfModule', label: 'Placement of the Module' },
        ],
      },
      {
        title: 'Content',
        fields: [
          { key: 'relevanceOfTopic', label: 'Relevance / Rationale', type: 'multiline' },
          { key: 'briefOfContent',   label: 'Brief of the Content',  type: 'multiline' },
          { key: 'mainContent',      label: 'Main Content',          type: 'multiline' },
          { key: 'link',             label: 'Link',                  type: 'link' },
          { key: 'attachment',       label: 'Attachment',            type: 'link' },
        ],
      },
      audit(),
    ],
  },

  'bulk-broadcast': {
    label:    'Bulk Broadcast',
    overline: 'DIA · Bulk Broadcast',
    createRoute: '/gt/pmu/broadcast',
    detailRoute: (id) => `/checker/bulk-broadcast/${id}`,
    columns: [
      { key: 'topic',             label: 'Topic' },
      { key: 'dateOfBroadcast',   label: 'Broadcast On', type: 'date' },
      { key: 'broadcastThrough',  label: 'Channel' },
    ],
    sections: [
      {
        title: 'Broadcast Details',
        fields: [
          { key: 'topic',              label: 'Topic' },
          { key: 'subjectLine',        label: 'Subject Line' },
          { key: 'dateOfBroadcast',    label: 'Date of Broadcast', type: 'date' },
          { key: 'broadcastThrough',   label: 'Broadcast Through' },
          { key: 'relevanceOfTopic',   label: 'Relevance of the Topic', type: 'multiline' },
          { key: 'sampleForBroadcast', label: 'Sample for the Broadcast', type: 'multiline' },
        ],
      },
      {
        title: 'Message',
        fields: [
          { key: 'mainContent', label: 'Main Content', type: 'multiline' },
          { key: 'link',        label: 'Link',        type: 'link' },
          { key: 'attachment',  label: 'Attachment',  type: 'link' },
        ],
      },
      audit(),
    ],
  },

  'discussion-forum': {
    label:    'Discussion Forum',
    overline: 'DIA · Discussion Forum',
    createRoute: '/gt/pmu/discussion',
    detailRoute: (id) => `/checker/discussion-forum/${id}`,
    columns: [
      { key: 'topic',      label: 'Topic' },
      { key: 'theme',      label: 'Theme' },
      { key: 'startDate',  label: 'Start', type: 'date' },
      { key: 'endDate',    label: 'End',   type: 'date' },
    ],
    sections: [
      {
        title: 'Thread Details',
        fields: [
          { key: 'topic',            label: 'Topic' },
          { key: 'theme',            label: 'Theme' },
          { key: 'globalOrOnlyMembers', label: 'Visibility' },
          { key: 'relevanceOfTopic', label: 'Relevance of the Topic', type: 'multiline' },
        ],
      },
      {
        title: 'Schedule',
        fields: [
          { key: 'startDate', label: 'Start Date', type: 'date' },
          { key: 'endDate',   label: 'End Date',   type: 'date' },
        ],
      },
      audit(),
    ],
  },

  'latest-developments': {
    label:    'Latest Developments',
    overline: 'DIA · Latest Developments',
    createRoute: '/gt/pmu/latest-developments',
    detailRoute: (id) => `/checker/latest-developments/${id}`,
    columns: [
      { key: 'topic',     label: 'Topic' },
      { key: 'startDate', label: 'Start', type: 'date' },
      { key: 'endDate',   label: 'End',   type: 'date' },
    ],
    sections: [
      {
        title: 'Entry Details',
        fields: [
          { key: 'topic',            label: 'Topic' },
          { key: 'relevanceOfTopic', label: 'Relevance of the Topic', type: 'multiline' },
          { key: 'startDate',        label: 'Start Date', type: 'date' },
          { key: 'endDate',          label: 'End Date',   type: 'date' },
        ],
      },
      audit(),
    ],
  },

  'pop-ups': {
    label:    'Pop-Ups',
    overline: 'DIA · Pop-Ups',
    createRoute: '/gt/pmu/pop-ups',
    detailRoute: (id) => `/checker/pop-ups/${id}`,
    columns: [
      { key: 'topic',     label: 'Topic' },
      { key: 'startDate', label: 'Start', type: 'date' },
      { key: 'endDate',   label: 'End',   type: 'date' },
    ],
    sections: [
      {
        title: 'Pop-up Details',
        fields: [
          { key: 'topic',            label: 'Topic' },
          { key: 'relevanceOfPopUp', label: 'Relevance of the Pop-up', type: 'multiline' },
          { key: 'startDate',        label: 'Start Date', type: 'date' },
          { key: 'endDate',          label: 'End Date',   type: 'date' },
          { key: 'attachments',      label: 'Attachments', type: 'link' },
        ],
      },
      audit(),
    ],
  },

  'surveys': {
    label:    'Survey',
    overline: 'DIA · Survey',
    createRoute: '/gt/pmu/survey',
    detailRoute: (id) => `/checker/surveys/${id}`,
    columns: [
      { key: 'topic',     label: 'Topic' },
      { key: 'sample',    label: 'Sample', type: 'number' },
      { key: 'startDate', label: 'Start',  type: 'date' },
      { key: 'endDate',   label: 'End',    type: 'date' },
    ],
    sections: [
      {
        title: 'Survey Details',
        fields: [
          { key: 'topic',            label: 'Topic' },
          { key: 'sample',           label: 'Sample of the Survey', type: 'multiline' },
          { key: 'startDate',        label: 'Survey Start Date', type: 'date' },
          { key: 'endDate',          label: 'Survey End Date',   type: 'date' },
          { key: 'bulkMessaging',    label: 'Bulk Messaging', type: 'chips' },
          { key: 'relevanceOfTopic', label: 'Relevance of the Topic', type: 'multiline' },
        ],
      },
      {
        title: 'Questionnaire',
        fields: [
          { key: 'surveyQuestionnaires', label: 'Questions', type: 'questionnaire' },
        ],
      },
      {
        title: 'Attachment',
        fields: [{ key: 'attachment', label: 'Attachment', type: 'link' }],
      },
      audit(),
    ],
  },

  'bdsp': {
    label:    'BDSP Onboarding',
    overline: 'DIA · BDSP Onboarding',
    createRoute: '/gt/pmu/bdsp',
    detailRoute: (id) => `/checker/bdsp/${id}`,
    columns: [
      { key: 'nameOfBdsp', label: 'Name' },
      { key: 'state',      label: 'State' },
      { key: 'district',   label: 'District' },
    ],
    sections: [
      {
        title: 'BDSP Identity',
        fields: [
          { key: 'nameOfBdsp', label: 'Name of BDSP' },
          { key: 'theme',      label: 'Theme' },
          { key: 'rationaleForOnboarding', label: 'Rationale for Onboarding', type: 'multiline' },
          { key: 'areaOfServiceExpertise', label: 'Area of Service / Expertise' },
        ],
      },
      {
        title: 'Location & Contact',
        fields: [
          { key: 'state',    label: 'State' },
          { key: 'district', label: 'District' },
          { key: 'contact',  label: 'Contact' },
          { key: 'email',    label: 'Email' },
          { key: 'kyc',      label: 'KYC', type: 'multiline' },
        ],
      },
      audit(),
    ],
  },

  'action-plans': {
    label:    'Action Plan',
    overline: 'IA · Action Plan (Annexure IV)',
    createRoute: null,
    detailRoute: (id) => `/checker/action-plans/${id}`,
    columns: [
      { key: 'industryAssociationName', label: 'Industry Association' },
      { key: 'state',                   label: 'State' },
    ],
    sections: [
      {
        title: 'Industry Association',
        fields: [
          { key: 'industryAssociationName', label: 'Industry Association' },
          { key: 'state',                   label: 'State' },
        ],
      },
      {
        title: 'Year-1 Activities',
        fields: [
          { key: 'activities', label: 'Activities', type: 'activities' },
        ],
      },
      audit(),
    ],
  },

  'bds-service-providers-onboarding': {
    label:    'PBSP Onboarding',
    overline: 'DIA · Panel BDS Provider',
    createRoute: '/gt/pmu/pbsp',
    detailRoute: (id) => `/checker/bds-service-providers-onboarding/${id}`,
    columns: [
      { key: 'bdsProviderName', label: 'Provider' },
      { key: 'state',           label: 'State' },
      { key: 'district',        label: 'District' },
      { key: 'sector',          label: 'Sector' },
    ],
    sections: [
      {
        title: 'Identity',
        fields: [
          { key: 'bdsProviderName', label: 'BDS Provider Name' },
          { key: 'doi',             label: 'Date of Incorporation', type: 'date' },
          { key: 'constitution',    label: 'Constitution' },
          { key: 'iaNature',        label: 'Nature of IA' },
          { key: 'sector',          label: 'Sector' },
        ],
      },
      {
        title: 'Address',
        fields: [
          { key: 'address',  label: 'Address', type: 'multiline' },
          { key: 'state',    label: 'State' },
          { key: 'district', label: 'District' },
          { key: 'pinCode',  label: 'PIN Code' },
        ],
      },
      {
        title: 'Coverage & Membership',
        fields: [
          { key: 'noOfOffices',              label: 'Number of Offices',                type: 'number' },
          { key: 'catTo242IdenClusterFlag',  label: '242-identified Cluster',           type: 'yesNo' },
          { key: 'clusterName',              label: 'Cluster Name' },
          { key: 'otherClusterIndusIa',      label: 'Other Cluster / IA' },
          { key: 'totIaMembers',             label: 'Total IA Members',                 type: 'number' },
          { key: 'totMsmeIaMembers',         label: 'Total MSME IA Members',            type: 'number' },
          { key: 'ownAssociationIaFlag',     label: 'Runs Own Association / IA',        type: 'yesNo' },
        ],
      },
      {
        title: 'Infrastructure',
        fields: [
          { key: 'availOfItInfra',            label: 'IT Infrastructure',               type: 'yesNo' },
          { key: 'availOfSecretariatStaffFlag', label: 'Secretariat Staff',             type: 'yesNo' },
        ],
      },
      {
        title: 'Contacts',
        fields: [
          { key: 'mainExecutiveName',   label: 'Main Executive Name' },
          { key: 'executiveContactNo',  label: 'Executive Contact Number' },
          { key: 'nodalContactName',    label: 'Nodal Contact Name' },
          { key: 'contactNumber',       label: 'Nodal Contact Number' },
          { key: 'emailId',             label: 'Email ID' },
          { key: 'areaOfExpertise',     label: 'Area of Expertise', type: 'multiline' },
        ],
      },
      {
        title: 'Performance',
        fields: [
          { key: 'totLeadCasesGen',    label: 'Total Lead Cases Generated', type: 'number' },
          { key: 'casesSanctionedAmt', label: 'Cases Sanctioned Amount',    type: 'money' },
          { key: 'casesDisbursedAmt',  label: 'Cases Disbursed Amount',     type: 'money' },
        ],
      },
      {
        title: 'SIDBI Mapping',
        fields: [
          { key: 'associateNameSidbiRoMappedWith', label: 'SIDBI RO Mapped With' },
          { key: 'associateNameSidbiBoMappedWith', label: 'SIDBI BO Mapped With' },
          { key: 'sidbiBseName',                   label: 'SIDBI BSE Name' },
          { key: 'bseContactNumber',               label: 'BSE Contact Number' },
          { key: 'bseEmailId',                     label: 'BSE Email ID' },
        ],
      },
      audit(),
    ],
  },
}

export const CONTENT_REVIEW_ORDER = [
  'dia-3c-info-series',
  'elearning-module-content',
  'bulk-broadcast',
  'discussion-forum',
  'latest-developments',
  'pop-ups',
  'surveys',
  'bdsp',
  'bds-service-providers-onboarding',
  'action-plans',
]
