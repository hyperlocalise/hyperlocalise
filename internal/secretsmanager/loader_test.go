package secretsmanager

import (
	"context"
	"errors"
	"testing"
	"time"

	awssdk "github.com/aws/aws-sdk-go-v2/aws"
	awssecretsmanager "github.com/aws/aws-sdk-go-v2/service/secretsmanager"
	"github.com/stretchr/testify/require"
)

type fakeAPI struct {
	secret string
	calls  int
	err    error
}

func (f *fakeAPI) GetSecretValue(context.Context, *awssecretsmanager.GetSecretValueInput, ...func(*awssecretsmanager.Options)) (*awssecretsmanager.GetSecretValueOutput, error) {
	f.calls++
	if f.err != nil {
		return nil, f.err
	}
	return &awssecretsmanager.GetSecretValueOutput{SecretString: awssdk.String(f.secret)}, nil
}

func TestLoaderCachesSecretValueUntilTTL(t *testing.T) {
	client := &fakeAPI{secret: `{"DATABASE_URL":"postgres://one"}`}
	loader, err := NewLoader(client, Config{ARN: "arn:secret", Key: "DATABASE_URL", CacheTTL: time.Hour})
	require.NoError(t, err)

	first, err := loader.Load(context.Background())
	require.NoError(t, err)
	second, err := loader.Load(context.Background())
	require.NoError(t, err)

	require.Equal(t, "postgres://one", first)
	require.Equal(t, first, second)
	require.Equal(t, 1, client.calls)
}

func TestLoaderRefreshesAfterTTL(t *testing.T) {
	client := &fakeAPI{secret: `{"DATABASE_URL":"postgres://one"}`}
	loader, err := NewLoader(client, Config{ARN: "arn:secret", Key: "DATABASE_URL", CacheTTL: 0})
	require.NoError(t, err)

	_, err = loader.Load(context.Background())
	require.NoError(t, err)
	client.secret = `{"DATABASE_URL":"postgres://two"}`
	value, err := loader.Load(context.Background())
	require.NoError(t, err)

	require.Equal(t, "postgres://two", value)
	require.Equal(t, 2, client.calls)
}

func TestLoaderUsesCachedSecretWhenRefreshFails(t *testing.T) {
	client := &fakeAPI{secret: `{"DATABASE_URL":"postgres://one"}`}
	loader, err := NewLoader(client, Config{ARN: "arn:secret", Key: "DATABASE_URL", CacheTTL: 0})
	require.NoError(t, err)

	value, err := loader.Load(context.Background())
	require.NoError(t, err)
	require.Equal(t, "postgres://one", value)

	client.err = errors.New("secrets manager unavailable")
	value, err = loader.Load(context.Background())
	require.NoError(t, err)
	require.Equal(t, "postgres://one", value)
	require.Equal(t, 2, client.calls)
}

func TestLoaderRejectsMissingField(t *testing.T) {
	client := &fakeAPI{secret: `{"OTHER":"value"}`}
	loader, err := NewLoader(client, Config{ARN: "arn:secret", Key: "DATABASE_URL", CacheTTL: time.Minute})
	require.NoError(t, err)

	_, err = loader.Load(context.Background())
	require.EqualError(t, err, `secret field "DATABASE_URL" is missing`)
}

func TestConfigFromEnvUsesConfiguredTTL(t *testing.T) {
	t.Setenv(SecretARNEnv, "arn:secret")
	t.Setenv(SecretKeyEnv, "DATABASE_URL")
	t.Setenv(SecretTTLSeconds, "42")

	config, err := ConfigFromEnv()
	require.NoError(t, err)
	require.Equal(t, 42*time.Second, config.CacheTTL)
}

func TestConfigsFromEnvReadsNamedReferences(t *testing.T) {
	t.Setenv("AWS_DEPLOY_ROLE_ARN", "arn:role")
	t.Setenv("DATABASE_ARN", "arn:database")
	t.Setenv("DATABASE_KEY", "DATABASE_URL")
	t.Setenv("DATABASE_CACHE_TTL_SECONDS", "42")
	t.Setenv("PROVIDER_ARN", "arn:provider")
	t.Setenv("PROVIDER_KEY", "API_KEY")

	configs, err := ConfigsFromEnv("DATABASE", "PROVIDER")
	require.NoError(t, err)
	require.Equal(t, Config{ARN: "arn:database", Key: "DATABASE_URL", CacheTTL: 42 * time.Second}, configs["DATABASE"])
	require.Equal(t, Config{ARN: "arn:provider", Key: "API_KEY", CacheTTL: DefaultCacheTTL}, configs["PROVIDER"])
}

func TestConfigsFromEnvRequiresKey(t *testing.T) {
	t.Setenv("DATABASE_ARN", "arn:database")
	t.Setenv("DATABASE_KEY", "")

	_, err := ConfigsFromEnv("DATABASE")
	require.EqualError(t, err, "DATABASE_KEY is required")
}

func TestConfigsFromEnvRequiresNames(t *testing.T) {
	_, err := ConfigsFromEnv()
	require.EqualError(t, err, "at least one secret reference name is required")
}

func TestCollectionLoadsNamedReferences(t *testing.T) {
	client := &fakeAPI{secret: `{"DATABASE_URL":"postgres://example"}`}
	collection, err := NewCollection(client, map[string]Config{
		"DATABASE": {ARN: "arn:database", Key: "DATABASE_URL", CacheTTL: time.Minute},
	})
	require.NoError(t, err)

	value, err := collection.Load(context.Background(), "DATABASE")
	require.NoError(t, err)
	require.Equal(t, "postgres://example", value)
	_, err = collection.Load(context.Background(), "MISSING")
	require.EqualError(t, err, `secret reference "MISSING" is not configured`)
}

func TestConfigFromEnvPrefersPoolerKey(t *testing.T) {
	t.Setenv(SecretARNEnv, "arn:secret")
	t.Setenv(SecretKeyEnv, "DATABASE_URL")
	t.Setenv(PoolerSecretKeyEnv, "")

	config, err := ConfigFromEnv()
	require.NoError(t, err)
	require.Equal(t, "DATABASE_URL", config.Key)
	require.False(t, config.Pooled)

	t.Setenv(PoolerSecretKeyEnv, "DATABASE_POOLER_URL")
	config, err = ConfigFromEnv()
	require.NoError(t, err)
	require.Equal(t, "DATABASE_POOLER_URL", config.Key)
	require.True(t, config.Pooled)

	direct, err := DirectConfigFromEnv()
	require.NoError(t, err)
	require.Equal(t, "DATABASE_URL", direct.Key)
	require.False(t, direct.Pooled)
}

func TestLoaderSetsExecModeForPooledURL(t *testing.T) {
	client := &fakeAPI{secret: `{"DATABASE_POOLER_URL":"postgres://app@pgbouncer:6432/app"}`}
	loader, err := NewLoader(client, Config{ARN: "arn:secret", Key: "DATABASE_POOLER_URL", CacheTTL: time.Hour, Pooled: true})
	require.NoError(t, err)

	value, err := loader.Load(context.Background())
	require.NoError(t, err)
	require.Equal(t, "postgres://app@pgbouncer:6432/app?default_query_exec_mode=cache_describe", value)
}
