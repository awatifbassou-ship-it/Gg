import { supabase } from './supabase';

export async function report(type: 'post' | 'reel' | 'comment' | 'user', id: string, t: (key: 'report' | 'reportSent' | 'errGeneric') => string) {
  if (!window.confirm(`${t('report')}?`)) return;
  const { error } = await supabase.from('reports').insert({ target_type: type, target_id: id, reason: 'user_report' });
  window.alert(t(error ? 'errGeneric' : 'reportSent'));
}
