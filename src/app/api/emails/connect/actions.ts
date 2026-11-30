'use server';
import { redirect } from 'next/navigation';
import { beginMailboxConnection } from '@/lib/mail-connect';
export async function connectEmailAction(){
    const url=await beginMailboxConnection();
    redirect(url);
}
