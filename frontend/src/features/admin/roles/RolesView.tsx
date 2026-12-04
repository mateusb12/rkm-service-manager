import { Fragment, useEffect, useState } from 'react';
import { CircleAlert, CircleCheck, Minus } from 'lucide-react';

import { Tooltip } from '../../../Tooltip';
import { buildPermissionGroups, matrixRoles, navigationNote, type PermissionCell, type PermissionGroup } from './permissions';
import { listRoleAccessRules } from './service';

function StateIcon({ cell }: { cell: PermissionCell }) {
  const icon =
    cell.state === 'allowed' ? (
      <CircleCheck size={17} aria-hidden="true" />
    ) : cell.state === 'restricted' ? (
      <CircleAlert size={17} aria-hidden="true" />
    ) : (
      <Minus size={17} aria-hidden="true" />
    );
  const color = cell.state === 'allowed' ? 'text-emerald-400' : cell.state === 'restricted' ? 'text-amber-300' : 'text-slate-600';
  const label = cell.state === 'allowed' ? 'Permitido' : cell.state === 'restricted' ? 'Restrito' : 'Não permitido';
  return (
    <Tooltip content={cell.reason ? `${label}: ${cell.reason}` : label} mode="anchor" targetClassName="inline-flex">
      <span className={`inline-flex items-center justify-center ${color}`} aria-label={label}>
        {icon}
      </span>
    </Tooltip>
  );
}

export function RolesView() {
  const [permissionGroups, setPermissionGroups] = useState<PermissionGroup[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void listRoleAccessRules()
      .then((roles) => {
        if (!cancelled) setPermissionGroups(buildPermissionGroups(roles));
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="rkm-card overflow-hidden">
      <header className="border-b border-rkmborder px-4 py-3 md:px-5">
        <h2 className="font-semibold text-slate-100">Permissões por cargo</h2>
      </header>
      {loadError ? (
        <p role="alert" className="px-5 py-8 text-sm text-rose-300">
          Não foi possível carregar as permissões dos cargos.
        </p>
      ) : !permissionGroups ? (
        <p className="px-5 py-8 text-sm text-slate-400" role="status">
          Carregando permissões…
        </p>
      ) : (
        <>
          <div className="overflow-auto">
            <table className="w-full min-w-[1000px] border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 top-0 z-30 w-[230px] min-w-[230px] border-b border-r border-rkmborder bg-rkmcard px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-500"
                  >
                    Permissão
                  </th>
                  {matrixRoles.map((role) => (
                    <th
                      key={role.key}
                      scope="col"
                      className="sticky top-0 z-20 w-[128px] min-w-[112px] border-b border-rkmborder bg-rkmcard px-2 py-3 text-center align-bottom text-xs font-semibold leading-4 text-slate-300"
                    >
                      <span className="mx-auto block max-w-[120px] whitespace-normal">{role.label}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {permissionGroups.map((group) => (
                  <Fragment key={group.id}>
                    <tr>
                      <th
                        colSpan={7}
                        scope="colgroup"
                        className="border-b border-rkmborder bg-rkmcard2/70 px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                      >
                        {group.label}
                      </th>
                    </tr>
                    {group.rows.map((permission) => (
                      <tr key={permission.id} className="group">
                        <th
                          scope="row"
                          className="sticky left-0 z-10 border-b border-r border-rkmborder bg-rkmcard px-4 py-2.5 text-left font-normal text-slate-300"
                        >
                          {permission.label}
                        </th>
                        {matrixRoles.map(({ key }) => (
                          <td key={key} className="border-b border-rkmborder px-2 py-2.5 text-center">
                            <StateIcon cell={permission.roles[key]} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          <footer className="flex flex-col gap-2 border-t border-rkmborder px-4 py-3 md:flex-row md:items-center md:justify-between md:px-5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400" aria-label="Legenda">
              <span className="inline-flex items-center gap-1.5">
                <CircleCheck size={15} className="text-emerald-400" /> Permitido
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Minus size={15} className="text-slate-600" /> Não permitido
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CircleAlert size={15} className="text-amber-300" /> Restrito; passe o cursor para ver a condição
              </span>
            </div>
            <p className="max-w-xl text-xs text-slate-500">{navigationNote}</p>
          </footer>
        </>
      )}
    </section>
  );
}
