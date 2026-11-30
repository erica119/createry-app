import BrandMark from '../shared/BrandMark'
import { ChefHat, UsersRound } from 'lucide-react'
import { firstNameOf } from '../../lib/people'
import type { User } from '@supabase/supabase-js'

interface Props {
  user: User
  onSelectUser: () => void
  onSelectCreator: () => void
}

export default function RoleSelect({ user, onSelectUser, onSelectCreator }: Props) {
  return (
    <div style={{ minHeight: '100vh', background: '#FBF8F3', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem', fontFamily: 'var(--font-sans)' }}>
      <div style={{ width: '100%', maxWidth: '560px' }}>
        <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.5rem' }}><BrandMark /></div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.75rem', color: '#14231C', margin: '0 0 0.5rem' }}>
            Welcome, {firstNameOf(user)}!
          </h1>
          <p style={{ color: '#3F4D45', margin: 0, fontSize: '0.95rem' }}>
            How will you be using Createry?
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          {/* User card */}
          <button
            onClick={onSelectUser}
            style={{
              background: 'white', border: '2px solid #E6E0D5', borderRadius: '16px',
              padding: '2rem 1.5rem', cursor: 'pointer', textAlign: 'left',
              fontFamily: 'var(--font-sans)', transition: 'all 0.2s ease',
              boxShadow: '0 1px 4px rgba(44,24,16,0.06)',
            }}
            onMouseEnter={e => (e.currentTarget.style.borderColor = '#B8401B')}
            onMouseLeave={e => (e.currentTarget.style.borderColor = '#E6E0D5')}
          >
            <div style={{ marginBottom: '1rem', color: '#B8401B' }}><UsersRound size={36} aria-hidden="true" /></div>
            <h3 style={{ fontFamily: 'var(--font-display)', color: '#14231C', margin: '0 0 0.5rem', fontSize: '1.1rem' }}>
              I'm cooking for my family
            </h3>
            <p style={{ color: '#3F4D45', margin: 0, fontSize: '0.85rem', lineHeight: 1.5 }}>
              Get personalized weekly meal plans and shopping lists for your household.
            </p>
          </button>

          {/* Creator card */}
          <button
            onClick={onSelectCreator}
            style={{
              background: '#14231C', border: '2px solid #14231C', borderRadius: '16px',
              padding: '2rem 1.5rem', cursor: 'pointer', textAlign: 'left',
              fontFamily: 'var(--font-sans)', transition: 'all 0.2s ease',
              boxShadow: '0 4px 16px rgba(44,24,16,0.2)',
            }}
          >
            <div style={{ marginBottom: '1rem', color: '#FFB38F' }}><ChefHat size={36} aria-hidden="true" /></div>
            <h3 style={{ fontFamily: 'var(--font-display)', color: 'white', margin: '0 0 0.5rem', fontSize: '1.1rem' }}>
              I'm a food creator
            </h3>
            <p style={{ color: 'rgba(255,255,255,0.7)', margin: '0 0 1rem', fontSize: '0.85rem', lineHeight: 1.5 }}>
              Launch your own branded meal planning app for your audience.
            </p>
            <span style={{ background: '#B8401B', color: 'white', fontSize: '0.7rem', fontWeight: '700', padding: '0.25rem 0.6rem', borderRadius: '20px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Creator Platform
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
