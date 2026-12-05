import {it,expect,vi} from 'vitest';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {ErrorText,Form} from '../src/components/ui';
import {ApiError} from '../src/lib/api';
it('displays an accessible conflict message without auto submitting',()=>{render(<ErrorText error={new ApiError(409,'Stale task version')}/>);expect(screen.getByRole('alert')).toHaveTextContent('Refresh the latest record');});
it('submits a valid form once',async()=>{const save=vi.fn().mockResolvedValue({});render(<Form fields={[{name:'title',label:'Title',required:true,min:2}]} onSave={save}/>);fireEvent.change(screen.getByLabelText('Title'),{target:{value:'Task one'}});fireEvent.click(screen.getByRole('button',{name:'Save'}));await waitFor(()=>expect(save).toHaveBeenCalledWith({title:'Task one'}));expect(save).toHaveBeenCalledTimes(1);});
it('shows a server rejection without reporting success',async()=>{const save=vi.fn().mockRejectedValue(new ApiError(403,'Forbidden'));render(<Form fields={[{name:'title',label:'Title',initial:'Task'}]} onSave={save}/>);fireEvent.click(screen.getByRole('button',{name:'Save'}));expect(await screen.findByRole('alert')).toHaveTextContent('Forbidden');expect(screen.queryByText('Saved successfully.')).toBeNull();});
