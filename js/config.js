/* Configuração do projeto Supabase (login + dados na nuvem).
   A chave "publishable" foi feita para ficar no site: quem protege os dados
   são as regras de segurança do banco (supabase/schema.sql), que deixam cada
   usuária ver só as próprias parcerias. Para voltar a guardar só no aparelho,
   deixe os dois campos vazios. */
window.APP_CONFIG = {
  supabaseUrl: 'https://ooockaoyoliytpzxcwhv.supabase.co',
  supabaseAnonKey: 'sb_publishable_Xu5luZNjgy1ihqyzlZJXSA_LBj-ZKeS',
  // Botão "Criar conta" na tela de entrar. Fica desligado até o app virar SaaS.
  // Para valer de verdade, desligue também no Supabase: Authentication > Sign In / Providers > "Allow new users to sign up".
  permitirCadastro: false,
};
