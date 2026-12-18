import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { EmptyState } from './index.js'

describe('EmptyState', () => {
  it('renders title, description and action', () => {
    render(
      <MemoryRouter>
        <EmptyState title="Nothing here" description="Add your first item." action={<button>Do it</button>} />
      </MemoryRouter>
    )
    expect(screen.getByText('Nothing here')).toBeInTheDocument()
    expect(screen.getByText('Add your first item.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Do it' })).toBeInTheDocument()
  })
})
