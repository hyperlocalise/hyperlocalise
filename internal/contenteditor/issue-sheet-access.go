package contenteditor

const ActiveOrgMembershipSQL = `m.workos_membership_id is not null and m.workos_membership_id not in ('', 'replacing') and m.workos_membership_id not like 'replacing:%'`
