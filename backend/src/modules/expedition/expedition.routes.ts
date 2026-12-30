import { Router } from 'express';
import { z } from 'zod';
import { expeditionRepository } from './expedition.repository';
export const expeditionRouter = Router();
const create = z.object({
  name: z.string().trim().min(1).max(100),
  unit: z.enum(['glasses','pages','minutes','times']),
  target: z.number().int().min(1).max(1000)
}).strict();
const entry = z.object({day:z.iso.date(),value:z.number().int().min(0).max(10000)}).strict();
expeditionRouter.get('/today', async (_req,res)=>res.json(await expeditionRepository.today()));
expeditionRouter.post('/habits', async (req,res)=>{
  const habit=await expeditionRepository.create(create.parse(req.body));
  if(!habit){res.status(409).json({message:'Archive a habit before adding another (maximum 12 active habits).'});return;}
  res.status(201).json(habit);
});
expeditionRouter.put('/habits/:id/today',async(req,res)=>{
  const result=await expeditionRepository.record(z.uuid().parse(req.params.id),entry.parse(req.body));
  if(result==='missing'){res.status(404).json({message:'Habit not found'});return;}
  if(result==='expired'){res.status(409).json({message:'The day has changed. Refresh Today before logging.'});return;}
  res.status(200).json(result);
});
expeditionRouter.delete('/habits/:id',async(req,res)=>{
  if(!await expeditionRepository.archive(z.uuid().parse(req.params.id))){res.status(404).json({message:'Habit not found'});return;}
  res.status(204).end();
});
