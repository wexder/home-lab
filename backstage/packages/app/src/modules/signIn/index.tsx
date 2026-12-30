import { SignInPage } from '@backstage/core-components';
import {
  configApiRef,
  githubAuthApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { createFrontendModule } from '@backstage/frontend-plugin-api';
import {
  SignInPageBlueprint,
  SignInPageProps,
} from '@backstage/plugin-app-react';

/**
 * GitHub login when `homelab.signIn` is "github", guest otherwise. The backend
 * side is switched by the same Secret, see github-login.sh in the Helm chart.
 */
const HomeLabSignInPage = (props: SignInPageProps) => {
  const github = useApi(configApiRef).getOptionalString('homelab.signIn');
  if (github !== 'github') {
    return <SignInPage {...props} providers={['guest']} />;
  }
  return (
    <SignInPage
      {...props}
      title="Home-lab"
      provider={{
        id: 'github-auth-provider',
        title: 'GitHub',
        message: 'Sign in with GitHub',
        apiRef: githubAuthApiRef,
      }}
    />
  );
};

export const signInModule = createFrontendModule({
  pluginId: 'app',
  extensions: [
    SignInPageBlueprint.make({
      params: { loader: async () => HomeLabSignInPage },
    }),
  ],
});
