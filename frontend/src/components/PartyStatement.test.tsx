import {afterEach,it,expect,vi} from 'vitest';
import {render,screen,cleanup,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import PartyStatement from './PartyStatement';
import {rpc} from '../services/api';
vi.mock('../services/api',()=>({rpc:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
it('shows the party item and outstanding quantity with the selected register and dates',async()=>{
 vi.mocked(rpc).mockResolvedValue([{entry_id:1,date:'2026-12-14',gp_number:'15',party_name:'Test Mill',serial_number:1,description:'Beam adapter',nos:'10',remaining_nos:'6',return_type:'Return',remarks:'By hand'}]);
 render(<MemoryRouter><PartyStatement search="Test Mill" kind="material" from="2026-12-01" to="2026-12-14"/></MemoryRouter>);
 await screen.findByText('Beam adapter');
 expect(screen.getByText('6 nos')).toBeTruthy();
 expect(screen.getByText('By hand')).toBeTruthy();
 await waitFor(()=>expect(rpc).toHaveBeenCalledWith('party_statement',{search_text:'Test Mill',kind_arg:'material',from_arg:'2026-12-01',to_arg:'2026-12-14'}));
 expect((screen.getByRole('button',{name:'Print statement'}) as HTMLButtonElement).disabled).toBe(false);
});

