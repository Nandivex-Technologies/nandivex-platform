import { seesCompanyFiles } from '../data/roles.js';
import CompanyFiles from '../components/CompanyFiles.jsx';
import Browser from '../components/storage/Browser.jsx';
import Drives from '../components/storage/Drives.jsx';
import AddressBar from '../components/storage/AddressBar.jsx';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import People from '../components/storage/People.jsx';
import SearchBox from '../components/storage/SearchBox.jsx';
import { isSuperAdmin, useSession } from '../lib/session.jsx';

/* Storage: "My storage" is private to you (managers can look into it, nobody else), "Shared" is for everyone.
   Managers also get "Employees" to open someone's personal space, read only. The rules are enforced by the API. */

export default function Storage() {
  const { user } = useSession();
  const boss = isSuperAdmin(user);
  const company = seesCompanyFiles(user?.role);
  const [params, setParams] = useSearchParams();
  // Cut or copied items. Kept here so they can be pasted into another folder or tab.
  const [clipboard, setClipboard] = useState(null);
  const [peopleQuery, setPeopleQuery] = useState('');
  const folder = params.get('folder') || '';
  // No tab is the list of drives. Older links to a Shared folder carry only the folder.
  const asked = params.get('tab') || (folder ? 'shared' : '');
  const tab = asked === 'shared' || asked === 'mine' || (asked === 'company' && company) || (asked === 'people' && boss) ? asked : 'home';
  const person = tab === 'people' ? params.get('user') || '' : '';
  const go = (next) => setParams(next, { replace: false });
  const goHome = () => go({});
  const drives = [['shared', 'Shared'], ['mine', 'My storage'], ...(boss ? [['people', 'Employees']] : []), ...(company ? [['company', 'Company files']] : [])];

  return (
    <>
      <div className="flex h-[calc(100dvh-var(--bar)-4rem)] min-h-[28rem] flex-col gap-4 lg:h-[calc(100dvh-var(--bar)-5rem)]">
        {tab === 'home' && (
          <div>
            <h1 className="text-2xl">Storage</h1>
            <p className="mt-1 text-sm text-muted">Keep important files here. My storage is private to you, Shared is for everyone.</p>
          </div>
        )}
        {/* Folders draw their own address bar, with the full path. */}
        {(tab === 'company' || (tab === 'people' && !person)) && (
          <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center">
            <AddressBar crumbs={[{ key: 'home', label: 'Storage', onClick: goHome }, { key: tab, label: drives.find(([k]) => k === tab)?.[1], onClick: () => go({ tab }) }]} />
            {tab === 'people' && <SearchBox value={peopleQuery} onChange={setPeopleQuery} placeholder="Search by name or role" />}
          </div>
        )}
        {tab === 'home' ? <Drives drives={drives} onOpen={(key) => go({ tab: key })} />
          : tab === 'company' ? <div className="min-h-0 flex-1 overflow-y-auto"><CompanyFiles /></div>
          : tab === 'people' && !person
          ? <People query={peopleQuery} onPick={(id) => go({ tab: 'people', user: id })} />
          : <Browser key={`${tab}:${person}`} scope={tab === 'shared' ? 'shared' : 'personal'} userId={person} folderId={folder} clipboard={clipboard} setClipboard={setClipboard} onHome={goHome} onPeople={() => go({ tab: 'people' })}
              onFolder={(id) => go({ tab, ...(person ? { user: person } : {}), ...(id ? { folder: id } : {}) })} />}
      </div>
    </>
  );
}
