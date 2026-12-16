import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import SecondDept, { DEPTS } from '../pages/SecondDept';

afterEach(() => { cleanup(); sessionStorage.clear(); });

function selectRank(rank: string, dept: string = 'SSPD') {
  sessionStorage.setItem('fib2nd', '1');
  render(<MemoryRouter><SecondDept /></MemoryRouter>);
  const heading = screen.getByRole('heading', { name: dept });
  const department = heading.parentElement;
  if (!department) throw new Error(`${dept} is missing`);
  fireEvent.click(within(department).getByRole('button', { name: rank }));
  return screen.getByRole('complementary');
}

const selectSspd = (rank: string) => selectRank(rank);

describe('SAST supervisor boundary', () => {
  it('treats Corporal as a patrol rank for transfers', () => {
    expect(DEPTS.SAST.find(rank => rank.name === 'Corporal')?.tier).toBe('officer');
    const result = selectRank('Corporal', 'SAST');
    expect(within(result).getByText('Agent Trainee')).toBeInTheDocument();
    expect(within(result).queryByText('Supervisory Special Agent')).not.toBeInTheDocument();
  });
  it('starts the supervisor group at Sergeant First Class', () => {
    const supervisors = DEPTS.SAST.filter(rank => rank.tier === 'super');
    expect(supervisors[supervisors.length - 1].name).toBe('Sergeant First Class');
    const result = selectRank('Sergeant First Class', 'SAST');
    expect(within(result).getByText('Supervisory Special Agent')).toBeInTheDocument();
    expect(within(result).queryByText('Agent Trainee')).not.toBeInTheDocument();
  });
});

describe('SSPD second department transfers', () => {
  it('maps Colonel to the existing command transfer ranks', () => {
    const result = selectSspd('Colonel');
    expect(within(result).getByText('Asst. Special Agent')).toBeInTheDocument();
    expect(within(result).getByText('Executive Agent')).toBeInTheDocument();
    expect(within(result).queryByText('Agent Trainee')).not.toBeInTheDocument();
  });
  it('maps Staff Sergeant, Sergeant and Specialist to supervisor tier', () => {
    expect(DEPTS.SSPD.filter(rank => rank.tier === 'super').map(rank => rank.name)).toEqual(['Staff Sergeant', 'Sergeant', 'Specialist']);
    const result = selectSspd('Specialist');
    expect(within(result).getByText('Supervisory Special Agent')).toBeInTheDocument();
    expect(within(result).queryByText('Executive Agent')).not.toBeInTheDocument();
  });
  it('keeps pre-supervisor Corporal and junior active officers in officer tier', () => {
    expect(DEPTS.SSPD.filter(rank => rank.tier === 'officer').map(rank => rank.name)).toEqual(['Corporal', 'Sr. Officer', 'Officer III', 'Officer II', 'Officer I', 'Jr. Officer', 'Probationary Officer']);
    expect(within(selectSspd('Corporal')).getByText('Agent Trainee')).toBeInTheDocument();
  });
  it('does not offer probationary officers a transfer', () => {
    const result = selectSspd('Probationary Officer');
    expect(within(result).getByText('not eligible')).toBeInTheDocument();
    expect(within(result).queryByText('Agent Trainee')).not.toBeInTheDocument();
  });
  it('does not offer retired reserve officers active FIB ranks', () => {
    const result = selectSspd('Reserve Officer');
    expect(within(result).queryByText('Branch Director')).not.toBeInTheDocument();
    expect(within(result).queryByText('Agent Trainee')).not.toBeInTheDocument();
  });
});