// Program → Project → Activity picker for an expense. The PPA an expense is linked to
// is what Budget Utilization rolls the spending up into (only the program is required
// for that; project and activity make the breakdown more precise).
import { useQuery } from '@tanstack/react-query';
import { FolderKanban } from 'lucide-react';
import api from '../../lib/api';
import SearchSelect from '../ui/SearchSelect';
import { EMPTY_PPA } from '../../lib/finance';

export default function PpaPicker({ value = EMPTY_PPA, onChange, hint = true }) {
  const { program = '', project = '', activity = '' } = value;
  const programsQ = useQuery({ queryKey: ['ppa-programs'], queryFn: async () => (await api.get('/programs')).data.programs || [] });
  const projectsQ = useQuery({
    queryKey: ['ppa-projects', program], enabled: !!program,
    queryFn: async () => (await api.get(`/programs/${program}/projects`)).data.projects || [],
  });
  const activitiesQ = useQuery({
    queryKey: ['ppa-activities', project], enabled: !!project,
    queryFn: async () => (await api.get(`/programs/projects/${project}/activities`)).data.activities || [],
  });
  // Money is spent only from approved programs (Ongoing or Completed); keep the current one listed
  const programs = (programsQ.data || []).filter((p) => ['ongoing', 'implemented', 'completed'].includes(p.status) || p._id === program);
  const projects = projectsQ.data || [];
  const activities = activitiesQ.data || [];

  return (
    <fieldset className="space-y-3 rounded-xl border border-border p-3">
      <legend className="flex items-center gap-1.5 px-1 text-sm font-medium text-muted">
        <FolderKanban aria-hidden="true" className="h-4 w-4 text-primary" /> Which program is this for?
      </legend>
      <SearchSelect label="Program" value={program} onChange={(v) => onChange({ program: v, project: '', activity: '' })}
        options={programs.map((p) => ({ value: p._id, label: p.title }))} loading={programsQ.isLoading}
        emptyLabel={programs.length ? 'Choose a program' : 'No approved program yet'} placeholder="Type part of the program name…" noneText="No approved program matches"
        hint={hint ? 'Type to search. Only approved programs (Ongoing or Completed) are listed. Not sure? Leave it blank; the Chairperson links it before approving.' : undefined} />
      {program && (projects.length > 0 || project) && (
        <div className="grid gap-3 sm:grid-cols-2">
          <SearchSelect label="Project (optional)" value={project} onChange={(v) => onChange({ program, project: v, activity: '' })}
            options={projects.map((p) => ({ value: p._id, label: p.title }))} emptyLabel="The whole program" placeholder="Type part of the project name…" noneText="No project matches" />
          {project && (activities.length > 0 || activity) && (
            <SearchSelect label="Activity (optional)" value={activity} onChange={(v) => onChange({ program, project, activity: v })}
              options={activities.map((x) => ({ value: x._id, label: x.title }))} emptyLabel="The whole project" placeholder="Type part of the activity name…" noneText="No activity matches" />
          )}
        </div>
      )}
    </fieldset>
  );
}
