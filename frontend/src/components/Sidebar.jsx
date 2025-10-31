import { NavLink } from 'react-router-dom'

export default function Sidebar() {
  return (
    <aside style={{width:260, padding:16, borderRight:'1px solid rgba(255,255,255,0.06)', position:'sticky', top:0, height:'100vh', background:'rgba(11,16,32,0.9)', backdropFilter:'blur(10px)'}}>
      <div style={{display:'flex', alignItems:'center', gap:8, marginBottom:16}}>
        <div className="brand">Prompt Optimizer</div>
      </div>
      <nav className="list">
        <NavLink to="/" end className={({isActive}) => isActive ? 'active' : undefined}>Dashboard</NavLink>
        <NavLink to="/optimize" className={({isActive}) => isActive ? 'active' : undefined}>Optimize</NavLink>
        <NavLink to="/history" className={({isActive}) => isActive ? 'active' : undefined}>History</NavLink>
        <NavLink to="/evaluation" className={({isActive}) => isActive ? 'active' : undefined}>Evaluation</NavLink>
        <NavLink to="/favorites" className={({isActive}) => isActive ? 'active' : undefined}>Favorites</NavLink>
        <NavLink to="/settings" className={({isActive}) => isActive ? 'active' : undefined}>Settings</NavLink>
        <NavLink to="/help" className={({isActive}) => isActive ? 'active' : undefined}>Help</NavLink>
      </nav>
      <div style={{position:'absolute', bottom:16, left:16, right:16, fontSize:12, color:'var(--muted)'}}>B2B Workspace</div>
    </aside>
  )
}
