import { expect, it } from 'vitest';
import { activeMemberRole } from '../../functions/src/authority';
import { resolveEffectivePermissions } from '../../src/config/permissionCatalog';

it('denies missing, inactive and unknown members; authority needs no token role', () => {
  expect(activeMemberRole()).toBeNull();
  expect(activeMemberRole({role:'super_admin'})).toBeNull();
  expect(activeMemberRole({status:'suspended', role:'secretary'})).toBeNull();
  expect(activeMemberRole({status:'active', role:'chief'})).toBeNull();
  for(const role of ['super_admin','secretary','member']) {
    expect(activeMemberRole({status:'active',role})).toBe(role);
    expect(activeMemberRole({status:'active',role:'member',claimRole:role})).toBe('member');
  }
});

it('does not carry custom export rights across demotion, revocation, archive or account change', () => {
  const user = {role:'member', status:'active', customRoleId:'signer'} as const;
  const defs = [{id:'signer', status:'active', permissions:{'meetings.records.export':true}}] as Parameters<typeof resolveEffectivePermissions>[1];
  expect(resolveEffectivePermissions(user,defs)['meetings.records.export']).toBe(true);
  expect(resolveEffectivePermissions({...user,customRoleId:null},defs)['meetings.records.export']).toBe(false);
  defs[0].status = 'archived';
  expect(resolveEffectivePermissions(user,defs)['meetings.records.export']).toBe(false);
  expect(resolveEffectivePermissions(null,defs)['meetings.propose']).toBe(false);
});
