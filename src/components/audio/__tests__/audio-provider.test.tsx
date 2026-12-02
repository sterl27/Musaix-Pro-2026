import React from 'react';
import { describe,it,expect,vi } from 'vitest';
import { render,screen,fireEvent,waitFor } from '@testing-library/react';
import { AudioProvider,useAudio } from '../audio-provider';
import { GlobalPlayer } from '../global-player';
function Consumer(){const a=useAudio();return <button onClick={()=>void a.select({id:'fixture',title:'Fixture',src:'/fixture.wav'})}>Load fixture</button>;}
describe('global player',()=>{
 it('keeps one media element through route-child replacement',async()=>{vi.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(()=>{});vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});vi.spyOn(HTMLMediaElement.prototype,'play').mockImplementation(async function(this:HTMLMediaElement){this.dispatchEvent(new Event('playing'));});const {rerender}=render(<AudioProvider><Consumer/><GlobalPlayer/><div>Studio</div></AudioProvider>);await waitFor(()=>expect(document.querySelectorAll('audio')).toHaveLength(1));const audio=document.querySelector('audio');fireEvent.click(screen.getByRole('button',{name:'Load fixture'}));await screen.findByText('Fixture');rerender(<AudioProvider><Consumer/><GlobalPlayer/><div>Canvas</div></AudioProvider>);expect(document.querySelector('audio')).toBe(audio);expect(screen.getByText('Fixture')).toBeInTheDocument();expect(screen.getByRole('slider',{name:'Seek'})).toBeInTheDocument();expect(screen.getByRole('slider',{name:'Volume'})).toBeInTheDocument();});
 it('has a useful empty state and disabled transport',()=>{render(<AudioProvider><GlobalPlayer/></AudioProvider>);expect(screen.getByText('Open a song to begin')).toBeInTheDocument();expect(screen.getByRole('button',{name:'Play'})).toBeDisabled();});
 it('allows Pause while a playing stream is buffering',async()=>{vi.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(()=>{});vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});vi.spyOn(HTMLMediaElement.prototype,'play').mockImplementation(async function(this:HTMLMediaElement){this.dispatchEvent(new Event('playing'));});render(<AudioProvider><Consumer/><GlobalPlayer/></AudioProvider>);fireEvent.click(screen.getByRole('button',{name:'Load fixture'}));await screen.findByText('Fixture');const element=document.querySelector('audio')!;Object.defineProperty(element,'paused',{value:false,configurable:true});fireEvent(element,new Event('waiting'));const pause=screen.getByRole('button',{name:'Pause'});expect(pause).toBeEnabled();fireEvent.click(pause);expect(screen.getByRole('button',{name:'Play'})).toBeEnabled();});

 it('moves playback into the studio header without a second media element', async () => {
   vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
   vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
   vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function(this: HTMLMediaElement) { this.dispatchEvent(new Event('playing')); });
   const { rerender } = render(<AudioProvider><Consumer/><GlobalPlayer inline /></AudioProvider>);
   expect(screen.queryByRole('region', { name: 'Audio player' })).not.toBeInTheDocument();
   const element = document.querySelector('audio');
   fireEvent.click(screen.getByRole('button', { name: 'Load fixture' }));
   await screen.findByText('Fixture');
   expect(screen.getByRole('region', { name: 'Audio player' })).toHaveClass('studio-player');
   expect(screen.getByRole('slider', { name: 'Seek' })).toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Queue' }));
   expect(screen.getByRole('heading', { name: /Up next/ })).toBeInTheDocument();
   rerender(<AudioProvider><Consumer/><GlobalPlayer /></AudioProvider>);
   expect(document.querySelector('audio')).toBe(element);
   expect(document.querySelectorAll('audio')).toHaveLength(1);
   expect(screen.getByText('Fixture', { selector: 'strong' })).toBeInTheDocument();
 });

});
