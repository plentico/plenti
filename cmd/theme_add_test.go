package cmd

import "testing"

func TestGetRepoName(t *testing.T) {
	tests := []struct {
		name string
		url  string
		want string
	}{
		{name: "repository URL", url: "https://github.com/plentico/plenti.co", want: "plenti.co"},
		{name: "repository URL with trailing slash", url: "https://github.com/plentico/plenti.co/", want: "plenti.co"},
		{name: "repository URL with multiple trailing slashes", url: "https://github.com/plentico/plenti.co///", want: "plenti.co"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := getRepoName(test.url); got != test.want {
				t.Errorf("getRepoName(%q) = %q, want %q", test.url, got, test.want)
			}
		})
	}
}
