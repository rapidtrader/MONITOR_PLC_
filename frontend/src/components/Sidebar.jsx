import { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { NAV_ITEMS, filterNavByModules } from '../config/navItems';

const NavIcon = ({ d }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
);

const SidebarNavLink = ({ item, onClose }) => (
  <NavLink
    to={item.path}
    end
    onClick={onClose}
    className={({ isActive }) =>
      `app-sidebar__link ${isActive ? 'app-sidebar__link--active' : ''}`
    }
  >
    {({ isActive }) => (
      <>
        <span className={`app-sidebar__icon app-sidebar__icon--${item.tone || 'violet'}`}>
          <NavIcon d={item.icon} />
        </span>
        <span className="app-sidebar__label">{item.label}</span>
      </>
    )}
  </NavLink>
);

const SidebarNavGroup = ({ item, onClose }) => {
  const { pathname } = useLocation();
  const childActive = item.children.some(
    (child) => pathname === child.path || pathname.startsWith(`${child.path}/`),
  );
  const [open, setOpen] = useState(childActive);

  useEffect(() => {
    if (childActive) setOpen(true);
  }, [childActive]);

  return (
    <div className={`app-sidebar__group ${open ? 'app-sidebar__group--open' : ''}`}>
      <button
        type="button"
        className={`app-sidebar__link app-sidebar__group-toggle ${childActive ? 'app-sidebar__group-toggle--active' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        <span className={`app-sidebar__icon app-sidebar__icon--${item.tone || 'indigo'}`}>
          <NavIcon d={item.icon} />
        </span>
        <span className="app-sidebar__label">{item.label}</span>
      </button>
      <div className="app-sidebar__subnav">
        {item.children.map((child) => (
          <NavLink
            key={child.path}
            to={child.path}
            end
            onClick={onClose}
            className={({ isActive }) =>
              `app-sidebar__sublink ${isActive ? 'app-sidebar__sublink--active' : ''}`
            }
          >
            {({ isActive }) => (
              <>
                <span className={`app-sidebar__subdot app-sidebar__subdot--${child.tone || 'violet'}`} />
                <span className="app-sidebar__label">{child.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </div>
  );
};

const Sidebar = ({ isOpen, onClose }) => {
  const { logout, username, role, allowedModules } = useAuth();
  const navigate = useNavigate();

  const items = useMemo(
    () => filterNavByModules(NAV_ITEMS, role, allowedModules),
    [role, allowedModules],
  );

  const handleLogout = () => {
    logout();
    navigate('/auth/login', { replace: true });
  };

  return (
    <>
      {isOpen && (
        <div className="app-sidebar-overlay" onClick={onClose} aria-hidden="true" />
      )}

      <aside className={`app-sidebar ${isOpen ? 'app-sidebar--open' : ''}`}>
        <div className="app-sidebar__top">
          <button
            type="button"
            className="app-sidebar__close lg:hidden"
            onClick={onClose}
            aria-label="Close menu"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          <div className="app-sidebar__brand">
            <div className="app-sidebar__logo">
              <NavIcon d="M9 3.75H6.75A2.25 2.25 0 004.5 6v10.5A2.25 2.25 0 006.75 19.5h10.5A2.25 2.25 0 0019.5 17.25V15M9 12.75h6m-6-3h6m-6-3h3" />
            </div>
            <div>
              <p className="app-sidebar__title">Monitor PLC</p>
              {username ? (
                <p className="app-sidebar__user">
                  {username}
                  {role ? ` · ${role}` : ''}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <nav className="app-sidebar__nav">
          {items.map((item) =>
            item.children ? (
              <SidebarNavGroup key={item.id} item={item} onClose={onClose} />
            ) : (
              <SidebarNavLink
                key={item.path || item.moduleKey || item.label}
                item={item}
                onClose={onClose}
              />
            ),
          )}
        </nav>

        <div className="app-sidebar__foot">
          <button type="button" className="app-sidebar__logout" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;