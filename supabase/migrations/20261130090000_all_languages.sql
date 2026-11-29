-- Every Sarvam language (TRD decision 23). Same list as LANGUAGES in shared/src/complaint.ts.

alter table public.profiles drop constraint profiles_language_check;
alter table public.profiles add constraint profiles_language_check check (language in ('en', 'hi', 'bn', 'gu', 'kn', 'ml', 'mr', 'od', 'pa', 'ta', 'te', 'as', 'brx', 'doi', 'kok', 'ks', 'mai', 'mni', 'ne', 'sa', 'sat', 'sd', 'ur'));

alter table public.complaints drop constraint complaints_language_check;
alter table public.complaints add constraint complaints_language_check check (language in ('en', 'hi', 'bn', 'gu', 'kn', 'ml', 'mr', 'od', 'pa', 'ta', 'te', 'as', 'brx', 'doi', 'kok', 'ks', 'mai', 'mni', 'ne', 'sa', 'sat', 'sd', 'ur'));

alter table public.conversation_messages drop constraint conversation_messages_language_check;
alter table public.conversation_messages add constraint conversation_messages_language_check check (language in ('en', 'hi', 'bn', 'gu', 'kn', 'ml', 'mr', 'od', 'pa', 'ta', 'te', 'as', 'brx', 'doi', 'kok', 'ks', 'mai', 'mni', 'ne', 'sa', 'sat', 'sd', 'ur'));
